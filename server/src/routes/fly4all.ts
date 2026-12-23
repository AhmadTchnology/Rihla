import { Router } from 'express';
import { randomBytes } from 'crypto';
import { z } from 'zod';
import {
  dateStripPrices,
  getEntry,
  getOfferById,
  isFresh,
  listEntries,
  listWatchRoutes,
  recordSearchRun,
  saveEntry,
  setWatchRouteActive,
  upsertWatchRoute,
  deleteWatchRoute,
} from '../scrapers/fly4all/cache';
import { scrapeFlights } from '../scrapers/fly4all/scraper';
import type { Fly4allOffer, SearchParams } from '../scrapers/fly4all/types';
import { getFlightsMarkupPercent, getPricingSettings, setPricingSettings } from '../db/settings';
import { pool } from '../db/users';
import { HttpError, limit, requireRole } from '../lib/auth';
import { sendBookingEmails } from '../lib/mailer';

const router = Router();

const TTL_MS = Number(process.env.FLY4ALL_TTL_MINUTES ?? 60) * 60_000;
const LIVE = process.env.FLY4ALL_LIVE === 'true';
const ADMIN_KEY = process.env.FLY4ALL_ADMIN_KEY ?? '';
const BOOKING_MAX_AGE_MINUTES = Number(process.env.FLY4ALL_BOOKING_MAX_AGE_MINUTES ?? 1440);

/** One live scrape at a time, so a burst of requests can't hammer the source. */
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

function validDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return false;
  const days = (d.getTime() - Date.now()) / 86_400_000;
  return days >= -1 && days <= 355;
}

function parse(q: Record<string, unknown>): SearchParams | string {
  const from = String(q.from ?? '').toUpperCase();
  const to = String(q.to ?? '').toUpperCase();
  const date = String(q.date ?? '');
  if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) return 'from and to must be 3-letter IATA codes, e.g. BGW';
  if (from === to) return 'from and to must differ';
  if (!validDate(date)) return 'date must be YYYY-MM-DD, today or later, within 355 days';
  return { from, to, date };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function applyMarkup(basePrice: number, markupPct: number): number {
  return round2(basePrice * (1 + markupPct / 100));
}

/** Public offer shape — NEVER includes base_price or markup. */
function publicOffer(o: Fly4allOffer, markupPct: number) {
  return {
    id: o.id,
    airline: o.airline,
    airlineLogo: o.airlineLogo,
    flightNumbers: o.flightNumbers,
    from: o.from,
    to: o.to,
    departAt: o.departAt,
    arriveAt: o.arriveAt,
    durationMinutes: o.durationMinutes,
    stops: o.stops,
    price: applyMarkup(o.price, markupPct),
    currency: o.currency,
    deepLink: o.deepLink,
  };
}

function nearbyDates(date: string): string[] {
  const d = new Date(`${date}T00:00:00Z`);
  const out: string[] = [];
  for (let delta = -3; delta <= 3; delta++) {
    const x = new Date(d.getTime() + delta * 86_400_000);
    out.push(x.toISOString().slice(0, 10));
  }
  return out;
}

async function logRun(params: SearchParams, status: 'ok' | 'error', offersCount: number, error?: string, startedAt?: Date) {
  try {
    await recordSearchRun(`${params.from}-${params.to}`, params.date, status, offersCount, error, startedAt);
  } catch (e) {
    console.error('[fly4all] failed to record search run:', e);
  }
}

/**
 * GET /api/fly4all/flights?from=BGW&to=IST&date=2027-01-15
 * Returns cached offers with markup applied at read time. Never exposes base price.
 */
router.get('/flights', limit(30, 60_000), async (req, res) => {
  const params = parse(req.query);
  if (typeof params === 'string') return res.status(400).json({ error: params });

  const cached = await getEntry(params);
  const wantsRefresh = req.query.refresh === '1';
  if (wantsRefresh) {
    const key = req.header('x-admin-key');
    const auth = (req as any).auth;
    const authed = (ADMIN_KEY && key === ADMIN_KEY) || auth?.user?.role === 'admin';
    if (!authed) return res.status(403).json({ error: 'refresh requires admin' });
  }

  const serve = async (entry: NonNullable<typeof cached>, stale: boolean) => {
    const markupPct = await getFlightsMarkupPercent();
    const offers = entry.offers.map((o) => publicOffer(o, markupPct));
    const stripRaw = await dateStripPrices(params.from, params.to, nearbyDates(params.date)).catch(() => []);
    const dateStrip = stripRaw.map((d) => ({ date: d.date, price: d.price == null ? null : applyMarkup(d.price, markupPct) }));
    return res.json({
      source: 'fly4all',
      stale,
      from: entry.from,
      to: entry.to,
      date: entry.date,
      fetchedAt: entry.fetchedAt,
      count: offers.length,
      offers,
      dateStrip,
    });
  };

  if (cached && isFresh(cached, TTL_MS) && !wantsRefresh) {
    return serve(cached, false);
  }

  if (LIVE) {
    const startedAt = new Date();
    try {
      const offers = await enqueue(() => scrapeFlights(params));
      await saveEntry(params, offers);
      await logRun(params, 'ok', offers.length, undefined, startedAt);
      const fresh = await getEntry(params);
      if (fresh) return serve(fresh, false);
    } catch (err: any) {
      console.error('[fly4all] live scrape failed:', err?.message || err);
      await logRun(params, 'error', 0, err?.message || String(err), startedAt);
      if (!cached) return res.status(502).json({ error: 'scrape_failed' });
    }
  }

  if (cached) return serve(cached, true);

  return res.status(404).json({
    error: 'not_cached',
    hint: 'Run `npm run scrape:fly4all -- --routes BGW-IST --in 14` or set FLY4ALL_LIVE=true.',
  });
});

// GET /api/fly4all/routes  -> what is currently cached (public, no prices beyond count)
router.get('/routes', async (_req, res) => {
  res.json({ routes: await listEntries() });
});

/**
 * GET /api/fly4all/markup (admin) — current flights raise %.
 * PUT /api/fly4all/markup (admin) — set flights raise %. Takes effect immediately (read-time).
 */
router.get('/markup', requireRole('admin'), async (_req, res) => {
  const settings = await getPricingSettings();
  res.json(settings);
});

router.put('/markup', requireRole('admin'), async (req, res) => {
  const body = z.object({
    flightsAdjustPct: z.coerce.number().min(-50).max(500),
    hotelsAdjustPct: z.coerce.number().min(-50).max(500).optional(),
  }).parse(req.body);
  const current = await getPricingSettings();
  const saved = await setPricingSettings({
    flightsAdjustPct: body.flightsAdjustPct,
    hotelsAdjustPct: body.hotelsAdjustPct ?? current.hotelsAdjustPct,
  });
  res.json(saved);
});

// ---------------- Watch routes (admin) ----------------
router.get('/watch-routes', requireRole('admin'), async (_req, res) => {
  res.json({ routes: await listWatchRoutes() });
});

router.post('/watch-routes', requireRole('admin'), async (req, res) => {
  const body = z.object({
    from: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/),
    to: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/),
    daysAhead: z.array(z.number().int().min(1).max(355)).min(1).max(20).default([14, 30]),
  }).parse(req.body);
  if (body.from === body.to) throw new HttpError(400, 'from and to must differ', 'BAD_ROUTE');
  const route = await upsertWatchRoute(body.from, body.to, body.daysAhead);
  res.status(201).json(route);
});

router.patch('/watch-routes/:from/:to', requireRole('admin'), async (req, res) => {
  const from = String(req.params.from || '').toUpperCase();
  const to = String(req.params.to || '').toUpperCase();
  const body = z.object({ active: z.boolean() }).parse(req.body);
  const route = await setWatchRouteActive(from, to, body.active);
  if (!route) throw new HttpError(404, 'Watch route not found', 'NOT_FOUND');
  res.json(route);
});

router.delete('/watch-routes/:from/:to', requireRole('admin'), async (req, res) => {
  const from = String(req.params.from || '').toUpperCase();
  const to = String(req.params.to || '').toUpperCase();
  const ok = await deleteWatchRoute(from, to);
  if (!ok) throw new HttpError(404, 'Watch route not found', 'NOT_FOUND');
  res.json({ ok: true });
});

// ---------------- Booking (real, server-priced) ----------------

const passengerSchema = z.object({
  title: z.string().trim().min(1).max(10),
  firstName: z.string().trim().min(2).max(40),
  lastName: z.string().trim().min(2).max(40),
  dob: z.string().trim().min(4).max(20).optional().default(''),
  passport: z.string().trim().min(4).max(30).optional().default(''),
  nationality: z.string().trim().min(2).max(40).optional().default(''),
});

const bookSchema = z.object({
  offerId: z.string().min(1),
  passengers: z.array(passengerSchema).min(1).max(9),
  contact: z.object({
    name: z.string().trim().min(2).max(80),
    email: z.string().trim().email(),
    phone: z.string().trim().min(6).max(30),
  }),
  // Accept known UI methods; store as string for manual processing.
  payment: z.string().trim().min(1).max(40).default('card'),
});

function makeRef(): string {
  return `RHL-${randomBytes(3).toString('hex').toUpperCase()}`;
}

function isExpired(expiresAt: string | null, fetchedAt: string): boolean {
  if (expiresAt) return new Date(expiresAt).getTime() < Date.now();
  // Fallback: fetched_at + max age
  return Date.now() - new Date(fetchedAt).getTime() > BOOKING_MAX_AGE_MINUTES * 60_000;
}

/**
 * POST /api/fly4all/book
 * Validates the offer exists + is not stale, recomputes final_price from stored
 * base_price + CURRENT admin %, creates a booking row (snapshot), emails admin
 * with manual-booking details, emails customer confirmation if possible.
 * Client price is NEVER trusted.
 */
router.post('/book', limit(10, 60_000), async (req, res) => {
  if (!pool) throw new HttpError(503, 'Database not configured', 'DB_NOT_CONFIGURED');
  const body = bookSchema.parse(req.body);

  const offer = await getOfferById(body.offerId);
  if (!offer) throw new HttpError(404, 'Offer not found. Please search again.', 'OFFER_NOT_FOUND');
  if (isExpired(offer.expiresAt, offer.fetchedAt)) {
    throw new HttpError(409, 'This offer has expired. Please search again for fresh prices.', 'OFFER_EXPIRED');
  }

  // Recompute server-side from stored base price + current markup. Never trust client price.
  const markupPct = await getFlightsMarkupPercent();
  const basePrice = round2(offer.price); // stored raw Fly4all base price
  const finalPrice = applyMarkup(basePrice, markupPct);
  const currency = offer.currency || 'USD';

  const ref = makeRef();
  const snapshot = { ...offer };

  const insert = await pool.query(
    `INSERT INTO fly4all_bookings
       (reference, offer_id, offer_snapshot, base_price, markup_percent, final_price, currency,
        passengers, contact_name, contact_email, contact_phone, status, payment)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'confirmed',$12)
     RETURNING id, reference, status, created_at`,
    [
      ref,
      offer.id,
      JSON.stringify(snapshot),
      basePrice,
      markupPct,
      finalPrice,
      currency,
      JSON.stringify(body.passengers),
      body.contact.name,
      body.contact.email,
      body.contact.phone,
      body.payment,
    ],
  );

  const row = insert.rows[0];

  // Emails (best-effort): customer confirmation + admin manual-booking notice.
  const emailResult = { adminSent: false, customerSent: false, error: null as string | null };
  try {
    const sent = await sendBookingEmails({
      reference: ref,
      status: 'confirmed',
      createdAt: row.created_at,
      offer: snapshot,
      passengers: body.passengers,
      contact: body.contact,
      basePrice,
      markupPercent: markupPct,
      finalPrice,
      currency,
      payment: body.payment,
    });
    emailResult.adminSent = sent.adminSent;
    emailResult.customerSent = sent.customerSent;
    emailResult.error = sent.error;
    if (sent.adminSent) {
      await pool.query(`UPDATE fly4all_bookings SET admin_email_sent_at = now() WHERE id = $1`, [row.id]);
    }
  } catch (e: any) {
    console.error('[fly4all] booking email failed:', e?.message || e);
    emailResult.error = e?.message || String(e);
  }

  // Audit log (best-effort; table created in migration 002).
  try {
    await pool.query(
      `INSERT INTO fly4all_email_log (booking_id, kind, to_email, ok, error) VALUES ($1,'admin',$2,$3,$4), ($1,'customer',$5,$6,$7)`,
      [row.id, process.env.ADMIN_NOTIFY_EMAIL || null, emailResult.adminSent, emailResult.adminSent ? null : emailResult.error,
       body.contact.email, emailResult.customerSent, emailResult.customerSent ? null : emailResult.error],
    );
  } catch { /* log table may not exist yet; never fail the booking */ }

  res.status(201).json({
    booking: {
      reference: ref,
      status: 'confirmed',
      offer: publicOffer({ ...offer, id: offer.id }, markupPct),
      passengers: body.passengers,
      contact: body.contact,
      finalPrice,
      currency,
      payment: body.payment,
      createdAt: row.created_at,
    },
    email: { customerSent: emailResult.customerSent, adminSent: emailResult.adminSent },
  });
});

// GET /api/fly4all/bookings/:ref — public confirmation lookup (no base/markup)
router.get('/bookings/:ref', limit(30, 60_000), async (req, res) => {
  if (!pool) throw new HttpError(503, 'Database not configured', 'DB_NOT_CONFIGURED');
  const ref = String(req.params.ref || '').trim().toUpperCase();
  const { rows } = await pool.query(
    `SELECT reference, status, offer_snapshot, final_price, currency, passengers, contact_name, contact_email, contact_phone, payment, created_at
     FROM fly4all_bookings WHERE reference = $1`,
    [ref],
  );
  if (!rows.length) throw new HttpError(404, 'Booking not found', 'NOT_FOUND');
  const b = rows[0];
  const snap = b.offer_snapshot || {};
  res.json({
    reference: b.reference,
    status: b.status,
    offer: {
      id: snap.id,
      airline: snap.airline,
      airlineLogo: snap.airlineLogo,
      flightNumbers: snap.flight_numbers ?? snap.flightNumbers ?? [],
      from: snap.from,
      to: snap.to,
      departAt: snap.depart_at ?? snap.departAt ?? null,
      arriveAt: snap.arrive_at ?? snap.arriveAt ?? null,
      durationMinutes: snap.duration_minutes ?? snap.durationMinutes ?? null,
      stops: snap.stops ?? null,
      price: Number(b.final_price),
      currency: b.currency,
      deepLink: snap.deep_link ?? snap.deepLink ?? null,
    },
    passengers: b.passengers,
    contact: { name: b.contact_name, email: b.contact_email, phone: b.contact_phone },
    finalPrice: Number(b.final_price),
    currency: b.currency,
    payment: b.payment,
    createdAt: b.created_at,
  });
});

// ---------------- Admin: list/manage bookings ----------------
router.get('/bookings', requireRole('admin'), async (req, res) => {
  if (!pool) throw new HttpError(503, 'Database not configured', 'DB_NOT_CONFIGURED');
  const status = typeof req.query.status === 'string' ? req.query.status : null;
  const params: any[] = [];
  let where = '';
  if (status) { params.push(status); where = `WHERE status = $1`; }
  const { rows } = await pool.query(
    `SELECT id, reference, status, offer_id, base_price, markup_percent, final_price, currency,
            contact_name, contact_email, contact_phone, passengers, offer_snapshot,
            admin_email_sent_at, payment, created_at
     FROM fly4all_bookings ${where} ORDER BY created_at DESC LIMIT 200`,
    params,
  );
  res.json({ bookings: rows.map((b) => ({ ...b, base_price: Number(b.base_price), markup_percent: Number(b.markup_percent), final_price: Number(b.final_price) })) });
});

router.patch('/bookings/:ref/status', requireRole('admin'), async (req, res) => {
  if (!pool) throw new HttpError(503, 'Database not configured', 'DB_NOT_CONFIGURED');
  const ref = String(req.params.ref || '').trim().toUpperCase();
  const body = z.object({ status: z.enum(['confirmed', 'ticketed', 'cancelled']) }).parse(req.body);
  const { rows } = await pool.query(
    `UPDATE fly4all_bookings SET status = $2 WHERE reference = $1 RETURNING reference, status`,
    [ref, body.status],
  );
  if (!rows.length) throw new HttpError(404, 'Booking not found', 'NOT_FOUND');
  res.json(rows[0]);
});

export default router;
