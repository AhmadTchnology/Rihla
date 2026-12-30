import { Router } from 'express';
import { z } from 'zod';
import { airports } from '../data/airports';
import { bookings, toClientBooking } from '../db/bookings';
import { dateStripPrices, getOfferById, recentRuns, saveOffers, type StoredOffer } from '../db/offers';
import { configuredProviders } from '../lib/providers';
import { cancellationRules, upsellOffers } from '../lib/providers/safarara';
import { getPricingSettings, setPricingSettings } from '../db/settings';
import { HttpError, limit, requireRole } from '../lib/auth';
import { adminBooking, publicBooking } from '../lib/bookingView';
import {
  changeStatus, createBookingSchema, createBooking, notifyBooking, quoteTrip, resolveTrip, unpaidBookingAllowed,
} from '../lib/bookingService';
import { agencyDiscountFor, round2, travelers } from '../lib/pricing';
import { search } from '../lib/flightSearch';
import { emailChannel } from '../lib/mailer';
import type { PaxCounts, SearchParams, Viewer } from '../types';

const router = Router();
const KNOWN = new Set(airports.map((a) => a.code));

function validDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return false;
  const days = (d.getTime() - Date.now()) / 86_400_000;
  return s >= new Date().toISOString().slice(0, 10) && days <= 355;
}

function parse(q: Record<string, unknown>): SearchParams {
  const from = String(q.from ?? '').toUpperCase();
  const to = String(q.to ?? '').toUpperCase();
  const date = String(q.date ?? '');
  if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) throw new HttpError(400, 'Choose valid airports', 'BAD_INPUT');
  if (from === to) throw new HttpError(400, 'Origin and destination must differ', 'BAD_INPUT');
  if (!validDate(date)) throw new HttpError(400, 'Choose a travel date from today up to 11 months ahead', 'BAD_DATE');
  return { from, to, date };
}

const nearbyDates = (date: string): string[] =>
  [-3, -2, -1, 0, 1, 2, 3].map((d) => new Date(Date.parse(`${date}T00:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10));

const paxFields = {
  adults: z.coerce.number().int().min(1).max(60).default(1),
  children: z.coerce.number().int().min(0).max(30).default(0),
  infants: z.coerce.number().int().min(0).max(30).default(0),
};

function checkPax(pax: PaxCounts, viewer?: Viewer): PaxCounts {
  const max = viewer?.user.role === 'agency' && viewer.agency?.status === 'active' ? 60 : 9;
  if (travelers(pax) > max) throw new HttpError(400, `At most ${max} travelers per booking`, 'TOO_MANY_PASSENGERS');
  if (pax.infants > pax.adults) throw new HttpError(400, 'Each infant needs an adult', 'BAD_PASSENGER');
  return pax;
}

/** Price of one flight for the whole passenger mix: admin raise first, then agency discount. */
function pricer(markupPct: number, viewer?: Viewer) {
  const discount = agencyDiscountFor(viewer);
  const publicPrice = (base: number) => round2(base * (1 + markupPct / 100));
  return { isAgencyRate: discount > 0, publicPrice, price: (base: number) => round2(publicPrice(base) * (1 - discount / 100)) };
}

function publicOffer(o: StoredOffer, p: ReturnType<typeof pricer>) {
  return {
    id: o.id, airline: o.airline, airlineLogo: o.airlineLogo, flightNumbers: o.flightNumbers, from: o.from, to: o.to,
    departAt: o.departAt, arriveAt: o.arriveAt, durationMinutes: o.durationMinutes, stops: o.stops, via: o.via,
    segments: o.segments, baggage: o.baggage, seatsLeft: o.seatsLeft,
    fareName: o.fareName ?? null, refundable: o.refundable ?? null,
    // What the checkout and result card need to know, without naming our supplier.
    requiresNationalId: o.provider === 'safarara', hasFareOptions: o.provider === 'safarara',
    price: p.price(o.price), publicPrice: p.publicPrice(o.price), currency: o.currency,
  };
}

/**
 * GET /api/flights?from=BGW&to=IST&date=2027-01-15&adults=2&children=1&infants=0
 * Prices are totals for those travelers, with the admin raise (and agency discount) applied at read time.
 * Responds 200 with fares, or 202 {status:"searching"} while the search is still running: poll again.
 */
router.get(['/', '/flights'], limit(60, 60_000, 'flight-search'), async (req, res) => {
  const params = parse(req.query);
  const pax = checkPax(z.object(paxFields).parse(req.query), req.auth);
  const force = req.query.refresh === '1';
  if (force && req.auth?.user.role !== 'admin') throw new HttpError(403, 'Refresh requires admin', 'FORBIDDEN');

  const out = await search(params, pax, { force });
  if (out.status === 'searching') {
    return res.status(202).json({ status: 'searching', retryAfterMs: 3000, ...params });
  }

  const settings = await getPricingSettings();
  const p = pricer(settings.flightsAdjustPct, req.auth);
  const strip = await dateStripPrices(params, pax, nearbyDates(params.date)).catch(() => []);
  res.json({
    status: out.status,
    ...params,
    pax,
    fetchedAt: out.fetchedAt,
    agencyRate: p.isAgencyRate,
    count: out.offers.length,
    offers: out.offers.map((o) => publicOffer(o, p)),
    dateStrip: strip.map((d) => ({ date: d.date, price: d.price == null ? null : p.price(d.price) })),
  });
});

// ---------------- Fare rules and fare upgrades (SafarAra only) ----------------
async function liveOfferOr404(id: string) {
  const o = await getOfferById(id);
  if (!o || o.expired) throw new HttpError(409, 'This fare has expired. Search again to see current fares.', 'OFFER_EXPIRED');
  return o;
}

router.get('/offers/:id/rules', limit(30, 60_000, 'flight-rules'), async (req, res) => {
  const o = await liveOfferOr404(String(req.params.id));
  res.json({ rules: o.provider === 'safarara' ? await cancellationRules(o.id) : [] });
});

router.get('/offers/:id/fares', limit(20, 60_000, 'flight-fares'), async (req, res) => {
  const o = await liveOfferOr404(String(req.params.id));
  if (o.provider !== 'safarara') return res.json({ offers: [] });
  const settings = await getPricingSettings();
  const params = { from: o.from, to: o.to, date: o.departDate };
  const options = await upsellOffers(o.id, params, o.pax, settings.fxRates);
  await saveOffers(params, o.pax, options.filter((x) => x.id !== o.id), { listed: false });
  const p = pricer(settings.flightsAdjustPct, req.auth);
  res.json({ offers: options.map((x) => publicOffer({ ...x, departDate: o.departDate, fetchedAt: o.fetchedAt, expired: false, pax: o.pax }, p)) });
});

// ---------------- Price quote (what checkout shows and what booking enforces) ----------------
const quoteBody = z.object({
  offerId: z.string().min(8).max(256),
  returnOfferId: z.string().min(8).max(256).optional(),
  ...paxFields,
});

router.post('/quote', limit(60, 60_000, 'flight-quote'), async (req, res) => {
  const b = quoteBody.parse(req.body);
  const pax = checkPax(b, req.auth);
  const trip = await resolveTrip(b.offerId, b.returnOfferId, pax);
  const q = await quoteTrip(trip, pax, req.auth);
  res.json({
    total: q.total, perPerson: q.perPerson, publicTotal: q.publicTotal, publicPerPerson: q.publicPerPerson,
    agencyRate: q.discountPercent > 0, currency: 'USD',
    requiresNationalId: [trip.outbound, trip.inbound].some((o) => o?.provider === 'safarara'),
    canBookOnline: unpaidBookingAllowed() || req.auth?.user.role === 'admin' || (req.auth?.user.role === 'agency' && req.auth.agency?.status === 'active'),
  });
});

// ---------------- Booking ----------------
router.post('/book', limit(10, 60_000, 'flight-book'), async (req, res) => {
  const input = createBookingSchema.parse(req.body);
  const { booking, duplicate } = await createBooking(input, req.auth);
  res.status(duplicate ? 200 : 201).json({ ...publicBooking(booking), booking: toClientBooking(booking), duplicate });
});

/** Guests look a booking up with reference + email; signed-in owners and admins need no email. */
router.get('/bookings/:ref', limit(30, 60_000, 'flight-lookup'), async (req, res) => {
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
  res.json({
    providers: configuredProviders().map((p) => p.name),
    shatiSandbox: (process.env.SHATI_API_BASE_URL || 'sandbox').includes('sandbox'),
    unpaidBooking: unpaidBookingAllowed(),
    emailChannel: emailChannel(),
    adminNotifyEmail: !!process.env.ADMIN_NOTIFY_EMAIL,
    unsentBookingEmails: await bookings.unsentCount(),
    recentRuns: await recentRuns(30),
  });
});

router.get('/wallets', requireRole('admin'), async (_req, res) => {
  const wallets = await Promise.all(configuredProviders().map(async (p) => {
    try { return { provider: p.name, ...(await p.wallet()) }; }
    catch (e) { return { provider: p.name, error: e instanceof Error ? e.message : 'unavailable' }; }
  }));
  res.json({ wallets });
});

router.get('/markup', requireRole('admin'), async (_req, res) => res.json(await getPricingSettings()));
router.put('/markup', requireRole('admin'), async (req, res) => {
  const body = z.object({ flightsAdjustPct: z.coerce.number().min(-50).max(500) }).parse(req.body);
  const cur = await getPricingSettings();
  res.json(await setPricingSettings({ ...cur, flightsAdjustPct: body.flightsAdjustPct }));
});

export default router;
