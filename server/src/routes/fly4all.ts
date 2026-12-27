import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config';
import { airports } from '../data/airports';
import { bookings, toClientBooking } from '../db/fly4allBookings';
import { getPricingSettings, setPricingSettings } from '../db/settings';
import { HttpError, limit, requireRole } from '../lib/auth';
import { adminBooking, publicBooking } from '../lib/bookingView';
import {
  changeStatus, createBookingSchema, createBooking, notifyBooking, quoteTrip, resolveTrip,
} from '../lib/fly4allBookingService';
import { agencyDiscountFor, round2 } from '../lib/fly4allPricing';
import { LIVE, search } from '../lib/fly4allSearch';
import { emailChannel } from '../lib/mailer';
import { shatiWalletBalance } from '../lib/shatiApi';
import {
  dateStripPrices, deleteWatchRoute, listEntries, listWatchRoutes, recentRuns, setWatchRouteActive, upsertWatchRoute,
} from '../scrapers/fly4all/cache';
import type { Fly4allOffer, SearchParams } from '../scrapers/fly4all/types';
import type { Viewer } from '../types';

const router = Router();
const KNOWN = new Set(airports.map((a) => a.code));

function validDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return false;
  const days = (d.getTime() - Date.now()) / 86_400_000;
  return days >= -1 && days <= 355;
}

function parse(q: Record<string, unknown>): SearchParams {
  const from = String(q.from ?? '').toUpperCase();
  const to = String(q.to ?? '').toUpperCase();
  const date = String(q.date ?? '');
  if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) throw new HttpError(400, 'Choose valid airports', 'BAD_INPUT');
  if (!KNOWN.has(from) || !KNOWN.has(to)) throw new HttpError(400, 'We do not serve this airport yet', 'UNKNOWN_AIRPORT');
  if (from === to) throw new HttpError(400, 'Origin and destination must differ', 'BAD_INPUT');
  if (!validDate(date)) throw new HttpError(400, 'Choose a travel date from today up to 11 months ahead', 'BAD_DATE');
  return { from, to, date };
}

const nearbyDates = (date: string): string[] =>
  [-3, -2, -1, 0, 1, 2, 3].map((d) => new Date(Date.parse(`${date}T00:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10));

/** Per-adult price for this viewer: admin raise first, then agency discount. Never exposes the base fare. */
function pricer(markupPct: number, viewer?: Viewer) {
  const discount = agencyDiscountFor(viewer);
  return {
    isAgencyRate: discount > 0,
    publicPrice: (base: number) => round2(base * (1 + markupPct / 100)),
    price: (base: number) => round2(round2(base * (1 + markupPct / 100)) * (1 - discount / 100)),
  };
}

function publicOffer(o: Fly4allOffer, p: ReturnType<typeof pricer>) {
  return {
    id: o.id, airline: o.airline, airlineLogo: o.airlineLogo, flightNumbers: o.flightNumbers, from: o.from, to: o.to,
    departAt: o.departAt, arriveAt: o.arriveAt, durationMinutes: o.durationMinutes, stops: o.stops, via: o.via,
    price: p.price(o.price), publicPrice: p.publicPrice(o.price), currency: o.currency,
  };
}

/**
 * GET /api/fly4all/flights?from=BGW&to=IST&date=2027-01-15
 * One-adult fares with the admin raise (and the agency discount for agency viewers) applied at read time.
 * Responds 200 with fares, or 202 {status:"searching"} while a live search is still running: poll again.
 */
router.get('/flights', limit(60, 60_000, 'fly4all-flights'), async (req, res) => {
  const params = parse(req.query);
  const wantsRefresh = req.query.refresh === '1';
  if (wantsRefresh && req.auth?.user.role !== 'admin') throw new HttpError(403, 'Refresh requires admin', 'FORBIDDEN');

  const out = await search(params, { forceRefresh: wantsRefresh });
  if (out.status === 'searching') {
    return res.status(202).json({ status: 'searching', refreshing: true, retryAfterMs: 3000, from: params.from, to: params.to, date: params.date });
  }
  if (!out.entry) {
    throw new HttpError(404, LIVE ? 'No fares found for this search' : 'No fares are available for this search yet', 'NO_FARES_YET');
  }

  const settings = await getPricingSettings();
  const p = pricer(settings.flightsAdjustPct, req.auth);
  const strip = await dateStripPrices(params.from, params.to, nearbyDates(params.date)).catch(() => []);
  res.json({
    source: config.flightProvider,
    status: out.status,
    stale: out.status === 'stale',
    refreshing: out.refreshing,
    from: out.entry.from, to: out.entry.to, date: out.entry.date,
    fetchedAt: out.entry.fetchedAt,
    agencyRate: p.isAgencyRate,
    count: out.entry.offers.length,
    offers: out.entry.offers.map((o) => publicOffer(o, p)),
    dateStrip: strip.map((d) => ({ date: d.date, price: d.price == null ? null : p.price(d.price) })),
  });
});

router.get('/routes', async (_req, res) => {
  res.json({ routes: await listEntries() });
});

// ---------------- Price quote (what checkout shows and what booking enforces) ----------------
const paxBody = z.object({
  offerId: z.string().min(8).max(64),
  returnOfferId: z.string().min(8).max(64).optional(),
  adults: z.coerce.number().int().min(1).max(60),
  children: z.coerce.number().int().min(0).max(30).default(0),
  infants: z.coerce.number().int().min(0).max(30).default(0),
});

router.post('/quote', limit(60, 60_000, 'fly4all-quote'), async (req, res) => {
  const b = paxBody.parse(req.body);
  const isAgency = req.auth?.user.role === 'agency' && req.auth.agency?.status === 'active';
  if (b.adults + b.children > (isAgency ? 60 : 9)) throw new HttpError(400, `At most ${isAgency ? 60 : 9} travelers per booking`, 'TOO_MANY_PASSENGERS');
  if (b.infants > b.adults) throw new HttpError(400, 'Each infant needs an adult', 'BAD_PASSENGER');
  const trip = await resolveTrip(b.offerId, b.returnOfferId, config.flightProvider === 'api' ? b : undefined);
  const q = await quoteTrip(trip, b, req.auth);
  res.json({
    total: q.total, perPerson: q.perPerson, publicTotal: q.publicTotal, publicPerPerson: q.publicPerPerson,
    agencyRate: q.discountPercent > 0, currency: 'USD',
    infantsNotPriced: config.flightProvider !== 'api' && b.infants > 0,
  });
});

// ---------------- Booking ----------------
router.post('/book', limit(10, 60_000, 'fly4all-book'), async (req, res) => {
  const input = createBookingSchema.parse(req.body);
  const { booking, duplicate } = await createBooking(input, req.auth);
  res.status(duplicate ? 200 : 201).json({ ...publicBooking(booking), booking: toClientBooking(booking), duplicate });
});

/** Guests look a booking up with reference + email; signed-in owners and admins need no email. */
router.get('/bookings/:ref', limit(30, 60_000, 'fly4all-lookup'), async (req, res) => {
  const b = await bookings.byRef(String(req.params.ref));
  const email = String(req.query.email ?? '').trim().toLowerCase();
  const viewer = req.auth;
  const owner = !!viewer && (viewer.user.role === 'admin' || b?.userId === viewer.user.id || (!!b?.agencyId && b.agencyId === viewer.agency?.id));
  if (!b || (!owner && b.contact.email !== email)) throw new HttpError(404, 'No booking matches that reference and email', 'NOT_FOUND');
  res.json(publicBooking(b));
});

// ---------------- Admin ----------------
router.get('/bookings', requireRole('admin'), async (_req, res) => {
  res.json({ bookings: (await bookings.list({ limit: 500 })).map(adminBooking) });
});

router.patch('/bookings/:ref/status', requireRole('admin'), async (req, res) => {
  const { status } = z.object({ status: z.enum(['confirmed', 'ticketed', 'cancelled']) }).parse(req.body);
  const b = await changeStatus(String(req.params.ref), status, { name: req.auth!.user.name, admin: true });
  res.json(adminBooking(b));
});

router.patch('/bookings/:ref/notes', requireRole('admin'), async (req, res) => {
  const { notes } = z.object({ notes: z.string().max(2000) }).parse(req.body);
  await bookings.setNotes(String(req.params.ref).toUpperCase(), notes);
  res.json({ ok: true });
});

router.post('/bookings/:ref/resend-email', requireRole('admin'), async (req, res) => {
  const b = await bookings.byRef(String(req.params.ref));
  if (!b) throw new HttpError(404, 'Booking not found', 'NOT_FOUND');
  const ok = await notifyBooking(b);
  res.json({ sent: ok });
});

router.get('/status', requireRole('admin'), async (_req, res) => {
  let database = '';
  try { database = new URL(config.databaseUrl).pathname.replace(/^\//, ''); } catch { /* empty */ }
  res.json({
    provider: config.flightProvider,
    database,
    shatiConfigured: !!process.env.SHATI_API_KEY,
    live: LIVE,
    schedule: config.flightProvider === 'scraper' && process.env.FLY4ALL_SCHEDULE === 'true',
    emailChannel: emailChannel(),
    adminNotifyEmail: !!process.env.ADMIN_NOTIFY_EMAIL,
    unsentBookingEmails: await bookings.unsentCount(),
    recentRuns: await recentRuns(30),
  });
});

router.get('/shati/wallet', requireRole('admin'), async (_req, res) => {
  if (config.flightProvider !== 'api') throw new HttpError(404, 'Shati API is not active', 'NOT_FOUND');
  res.json(await shatiWalletBalance());
});

router.get('/markup', requireRole('admin'), async (_req, res) => res.json(await getPricingSettings()));
router.put('/markup', requireRole('admin'), async (req, res) => {
  const body = z.object({ flightsAdjustPct: z.coerce.number().min(-50).max(500) }).parse(req.body);
  const cur = await getPricingSettings();
  res.json(await setPricingSettings({ ...cur, flightsAdjustPct: body.flightsAdjustPct }));
});

router.get('/watch-routes', requireRole('admin'), async (_req, res) => res.json({ routes: await listWatchRoutes() }));

const code = z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/);
router.post('/watch-routes', requireRole('admin'), async (req, res) => {
  const body = z.object({ from: code, to: code, daysAhead: z.array(z.number().int().min(1).max(355)).min(1).max(20).default([14, 30, 60]) }).parse(req.body);
  if (body.from === body.to) throw new HttpError(400, 'from and to must differ', 'BAD_ROUTE');
  if (!KNOWN.has(body.from) || !KNOWN.has(body.to)) throw new HttpError(400, 'Unknown airport', 'UNKNOWN_AIRPORT');
  res.status(201).json(await upsertWatchRoute(body.from, body.to, body.daysAhead));
});

router.patch('/watch-routes/:from/:to', requireRole('admin'), async (req, res) => {
  const { active } = z.object({ active: z.boolean() }).parse(req.body);
  const r = await setWatchRouteActive(String(req.params.from).toUpperCase(), String(req.params.to).toUpperCase(), active);
  if (!r) throw new HttpError(404, 'Watch route not found', 'NOT_FOUND');
  res.json(r);
});

router.delete('/watch-routes/:from/:to', requireRole('admin'), async (req, res) => {
  if (!(await deleteWatchRoute(String(req.params.from).toUpperCase(), String(req.params.to).toUpperCase()))) {
    throw new HttpError(404, 'Watch route not found', 'NOT_FOUND');
  }
  res.json({ ok: true });
});
export default router;
