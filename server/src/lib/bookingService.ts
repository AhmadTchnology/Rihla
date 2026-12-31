import { randomInt } from 'crypto';
import { z } from 'zod';
import { agencies } from '../db/agencies';
import { bookings, type BookingPassenger, type BookingRecord, type OfferSnapshot, type ProviderInfo } from '../db/bookings';
import { getOfferById, paxKey, setOfferPrice, type StoredOffer } from '../db/offers';
import { providers } from './providers';
import { PriceChanged, toUsd, type OrderState, type Prepared } from './providers/types';
import { getPricingSettings } from '../db/settings';
import { needPool } from '../db/users';
import { agencyDiscountFor, quote, round2, type PriceQuote } from './pricing';
import { nationalityIso2 } from './countries';
import { HttpError } from './errors';
import { esc, sendAdminNotice, sendBookingEmails, sendTicketEmail } from './mailer';
import type { PaxCounts, ProviderName, Viewer } from '../types';

const REF_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O/1/I/L
const newReference = () => `RHL-${Array.from({ length: 8 }, () => REF_ALPHABET[randomInt(REF_ALPHABET.length)]).join('')}`;

// ---------- input validation ----------
const latinName = z.string().trim().min(1, 'Names must match the passport').max(40)
  .regex(/^[A-Za-z][A-Za-z '\-]*$/, 'Enter names in English letters exactly as in the passport')
  .transform((s) => s.replace(/\s+/g, ' ').toUpperCase());
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD');

export const passengerSchema = z.object({
  type: z.enum(['adult', 'child', 'infant']),
  title: z.enum(['MR', 'MRS', 'MS', 'MISS', 'MSTR']).default('MR'),
  firstName: latinName,
  lastName: latinName,
  dob: isoDate,
  passport: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6,12}$/, 'Passport number looks wrong'),
  passportExpiry: isoDate,
  /** Required by SafarAra for Iranian travelers. */
  nationalId: z.string().trim().max(20).optional(),
  nationality: z.string().trim().min(2).max(40).refine((v) => !!nationalityIso2(v), 'Choose a valid nationality'),
});

export const createBookingSchema = z.object({
  offerId: z.string().min(8).max(256),
  returnOfferId: z.string().min(8).max(256).optional(),
  /** The total the customer saw. If the live price differs, the booking is refused with PRICE_CHANGED. */
  expectedTotal: z.coerce.number().positive(),
  passengers: z.array(passengerSchema).min(1).max(60),
  contact: z.object({
    name: z.string().trim().min(2).max(80),
    email: z.string().trim().toLowerCase().email().max(120),
    phone: z.string().trim().regex(/^\+?[0-9 ()\-]{7,20}$/, 'Phone number looks wrong'),
  }),
  payment: z.enum(['office', 'bank', 'zaincash', 'qicard', 'fastpay', 'wallet']).default('office'),
  idempotencyKey: z.string().trim().regex(/^[A-Za-z0-9_-]{16,64}$/).optional(),
});
export type CreateBookingInput = z.infer<typeof createBookingSchema>;

const DAY = 86_400_000;
const ageOn = (dob: string, on: string): number => {
  const b = new Date(`${dob}T00:00:00Z`), d = new Date(`${on}T00:00:00Z`);
  let age = d.getUTCFullYear() - b.getUTCFullYear();
  if (d.getUTCMonth() < b.getUTCMonth() || (d.getUTCMonth() === b.getUTCMonth() && d.getUTCDate() < b.getUTCDate())) age--;
  return age;
};

/** Airline rules: adult 12+, child 2-11, infant under 2 on the travel date; passport valid 6 months past the last flight. */
export function validatePassengers(passengers: CreateBookingInput['passengers'], firstDate: string, lastDate: string, isAgency: boolean): PaxCounts {
  const pax: PaxCounts = { adults: 0, children: 0, infants: 0 };
  for (const p of passengers) {
    if (Number.isNaN(Date.parse(p.dob)) || p.dob > new Date().toISOString().slice(0, 10)) {
      throw new HttpError(400, `Date of birth is invalid for ${p.firstName} ${p.lastName}`, 'BAD_PASSENGER');
    }
    const age = ageOn(p.dob, lastDate);
    const ok = p.type === 'adult' ? age >= 12 : p.type === 'child' ? age >= 2 && age <= 11 : age < 2;
    if (!ok) throw new HttpError(400, `${p.firstName} ${p.lastName}: the date of birth does not match the ${p.type} fare on the travel date`, 'BAD_PASSENGER');
    if (p.type === 'infant' && ageOn(p.dob, firstDate) < 0) throw new HttpError(400, 'Infant date of birth is invalid', 'BAD_PASSENGER');
    const minExpiry = new Date(Date.parse(`${lastDate}T00:00:00Z`) + 180 * DAY).toISOString().slice(0, 10);
    if (Number.isNaN(Date.parse(p.passportExpiry)) || p.passportExpiry < minExpiry) {
      throw new HttpError(400, `${p.firstName} ${p.lastName}: the passport must be valid for at least 6 months after the trip`, 'PASSPORT_EXPIRY');
    }
    if (p.type === 'adult') pax.adults++; else if (p.type === 'child') pax.children++; else pax.infants++;
  }
  if (pax.adults < 1) throw new HttpError(400, 'At least one adult is required', 'BAD_PASSENGER');
  if (pax.infants > pax.adults) throw new HttpError(400, 'Each infant needs an adult', 'BAD_PASSENGER');
  const max = isAgency ? 60 : 9;
  if (passengers.length > max) throw new HttpError(400, `At most ${max} travelers per booking`, 'TOO_MANY_PASSENGERS');
  return pax;
}

const snapshotOf = (o: StoredOffer) => {
  const { fetchedAt: _f, expired: _e, pax: _p, ...rest } = o;
  return rest;
};

export interface ResolvedTrip { outbound: StoredOffer; inbound: StoredOffer | null }

const GONE = 'This fare has expired. Search again to see current fares.';

async function liveOffer(id: string, pax: PaxCounts): Promise<StoredOffer> {
  const o = await getOfferById(id);
  if (!o || o.expired) throw new HttpError(409, GONE, 'OFFER_EXPIRED');
  // A provider offer is only valid for the passengers it was searched with.
  if (paxKey(o.pax) !== paxKey(pax)) throw new HttpError(409, 'The travelers changed. Search again for this group.', 'PAX_MISMATCH');
  return o;
}

export async function resolveTrip(offerId: string, returnOfferId: string | undefined, pax: PaxCounts): Promise<ResolvedTrip> {
  const outbound = await liveOffer(offerId, pax);
  if (!returnOfferId) return { outbound, inbound: null };
  const inbound = await liveOffer(returnOfferId, pax);
  if (inbound.from !== outbound.to || inbound.to !== outbound.from) throw new HttpError(400, 'The return flight must go the other way', 'BAD_TRIP');
  // Both times are local to the destination, so they can be compared directly.
  const tooEarly = outbound.arriveAt && inbound.departAt ? inbound.departAt <= outbound.arriveAt : inbound.departDate < outbound.departDate;
  if (tooEarly) throw new HttpError(400, 'The return flight leaves before the outbound flight arrives', 'BAD_TRIP');
  return { outbound, inbound };
}

const legsOf = (t: ResolvedTrip) => (t.inbound ? [t.outbound, t.inbound] : [t.outbound]);

/** Price a resolved trip for a viewer (admin raise, then the agency discount if the viewer is an active agency). */
export async function quoteTrip(trip: ResolvedTrip, pax: PaxCounts, viewer?: Viewer): Promise<PriceQuote> {
  const settings = await getPricingSettings();
  return quote(legsOf(trip).map((l) => l.price), settings.flightsAdjustPct, agencyDiscountFor(viewer), pax);
}

/** Booking spends the provider wallet, so unpaid public bookings are off unless the owner turns them on. */
export const unpaidBookingAllowed = () => process.env.BOOK_WITHOUT_PAYMENT === 'true';

interface Leg { offer: StoredOffer; prepared: Prepared; state?: OrderState; error?: string }

const releaseAll = async (legs: Leg[]) => {
  for (const l of legs.filter((x) => !x.state)) {
    await l.prepared.release().catch((e) => console.error(`[${l.offer.provider}] could not release order ${l.prepared.orderId}: ${e instanceof Error ? e.message : e}`));
  }
};

/**
 * Two phases. First every leg is prepared (no money moves). Only then is each one committed. A commit cannot be
 * undone, so if a later leg fails after an earlier one succeeded, the booking is kept and flagged for the team.
 */
async function bookLegs(trip: ResolvedTrip, input: CreateBookingInput, q: PriceQuote, pax: PaxCounts): Promise<Leg[]> {
  const offers = legsOf(trip);
  const legs: Leg[] = [];

  const priceChanged = async (offer: StoredOffer, change: PriceChanged): Promise<never> => {
    const { fxRates } = await getPricingSettings();
    const usd = toUsd(Number(change.amount), change.currency || offer.providerCurrency, fxRates);
    if (!(usd && usd > 0)) throw new HttpError(409, 'This fare changed. Search again to see current fares.', 'OFFER_EXPIRED');
    await setOfferPrice(offer.id, usd, change.amount, change.currency || offer.providerCurrency);
    const next = quote(offers.map((o) => (o.id === offer.id ? usd : o.price)), q.markupPercent, q.discountPercent, pax);
    throw new HttpError(409, 'The price changed since you searched', 'PRICE_CHANGED', { newTotal: next.total, previousTotal: input.expectedTotal });
  };

  try {
    for (const offer of offers) {
      const prepared = await providers[offer.provider].prepare(offer, input.contact, input.passengers)
        .catch((e) => { if (e instanceof PriceChanged) return priceChanged(offer, e); throw e; });
      legs.push({ offer, prepared });
    }
    for (const leg of legs) {
      try {
        leg.state = await leg.prepared.commit();
      } catch (e) {
        const earlier = legs.some((l) => l.state);
        if (!earlier) { if (e instanceof PriceChanged) await priceChanged(leg.offer, e); throw e; }
        leg.error = e instanceof PriceChanged ? 'the price changed' : e instanceof Error ? e.message : String(e);
        leg.state = { status: 'failed', outcome: 'failed', pnrs: [], etickets: [], pdfUrls: [] };
      }
    }
    return legs;
  } catch (e) {
    await releaseAll(legs);
    throw e;
  }
}

/** What the providers have told us so far, one entry per leg. */
export function providerInfoOf(providerNames: ProviderName[], states: OrderState[]): ProviderInfo {
  return {
    providers: providerNames,
    statuses: states.map((s) => s.status),
    pnrs: [...new Set(states.flatMap((s) => s.pnrs))],
    etickets: states.flatMap((s) => s.etickets),
    pdfUrls: states.flatMap((s) => s.pdfUrls),
    problem: states.some((s) => s.outcome === 'failed'),
    checkedAt: new Date().toISOString(),
  };
}

function isUniqueViolation(e: unknown, constraintHint: string): boolean {
  const err = e as { code?: string; constraint?: string };
  return err?.code === '23505' && (err.constraint ?? '').includes(constraintHint);
}

const pending = new Map<string, Promise<{ booking: BookingRecord; duplicate: boolean }>>();

/** A double-click or client retry must not create a second set of Shati orders. */
/** Money was spent at a provider but the booking could not be saved: a person has to sort it out. */
async function reportOrphans(legs: Leg[], reason: string): Promise<void> {
  const list = legs.map((l) => `${l.offer.provider} ${l.prepared.orderId}`).join(', ');
  console.error(`[booking] ORPHANED provider orders (${reason}): ${list}`);
  await sendAdminNotice('[Rihla] ACTION NEEDED: provider orders without a booking', `<p>${esc(list)}</p><p>${esc(reason)}</p>`);
}

export async function createBooking(input: CreateBookingInput, viewer?: Viewer): Promise<{ booking: BookingRecord; duplicate: boolean }> {
  const key = input.idempotencyKey;
  if (!key) return createOnce(input, viewer);
  const running = pending.get(key);
  if (running) return { booking: (await running).booking, duplicate: true };
  const job = createOnce(input, viewer).finally(() => pending.delete(key));
  pending.set(key, job);
  return job;
}

async function createOnce(input: CreateBookingInput, viewer?: Viewer): Promise<{ booking: BookingRecord; duplicate: boolean }> {
  if (input.idempotencyKey) {
    const dup = await bookings.byIdempotencyKey(input.idempotencyKey);
    if (dup) return { booking: dup, duplicate: true };
  }
  const isAgency = viewer?.user.role === 'agency' && viewer.agency?.status === 'active';
  if (input.payment === 'wallet' && !isAgency) {
    throw new HttpError(403, 'Wallet payment is available to active agency accounts only', 'AGENCY_NOT_ACTIVE');
  }

  const first = await getOfferById(input.offerId);
  const back = input.returnOfferId ? await getOfferById(input.returnOfferId) : null;
  if (!first || (input.returnOfferId && !back)) throw new HttpError(409, GONE, 'OFFER_EXPIRED');
  const pax = validatePassengers(input.passengers, first.departDate, (back ?? first).departDate, !!isAgency);
  const trip = await resolveTrip(input.offerId, input.returnOfferId, pax);
  const { outbound, inbound } = trip;
  const q = await quoteTrip(trip, pax, viewer);
  if (Math.abs(q.total - input.expectedTotal) > 0.01) {
    throw new HttpError(409, 'The price changed since you searched', 'PRICE_CHANGED', { newTotal: q.total, previousTotal: input.expectedTotal });
  }
  // Check the wallet before reserving seats. moveMoney() below re-checks under a row lock.
  if (input.payment === 'wallet' && (viewer?.agency?.walletBalance ?? 0) < q.total) {
    throw new HttpError(402, 'The wallet balance is not enough', 'INSUFFICIENT_BALANCE');
  }

  if (input.payment !== 'wallet' && viewer?.user.role !== 'admin' && !unpaidBookingAllowed()) {
    throw new HttpError(403, 'Please contact us to pay for and complete this booking.', 'PAYMENT_REQUIRED');
  }

  const legs = await bookLegs(trip, input, q, pax);
  const orderIds = legs.map((l) => l.prepared.orderId);
  const info = providerInfoOf(legs.map((l) => l.offer.provider), legs.map((l) => l.state!));
  const snapshot: OfferSnapshot = { ...snapshotOf(outbound), ...(inbound ? { inbound: snapshotOf(inbound) } : {}) };
  const passengers: BookingPassenger[] = input.passengers.map((p) => ({ ...p }));
  const by = viewer?.user.name ?? 'guest';

  try {
  for (let attempt = 0; attempt < 5; attempt++) {
    const reference = newReference();
    const client = await needPool().connect();
    try {
      await client.query('BEGIN');
      let walletCharged = 0;
      if (input.payment === 'wallet' && viewer?.agency) {
        await agencies.moveMoney(viewer.agency.id, -q.total, 'booking', reference, by, client);
        walletCharged = q.total;
      }
      const booking = await bookings.insert(client, {
        reference, offerId: outbound.id, returnOfferId: inbound?.id ?? null, snapshot, passengers, pax,
        contact: input.contact, basePrice: q.base, markupPercent: q.markupPercent, publicPrice: q.publicTotal, finalPrice: q.total,
        currency: 'USD', payment: input.payment, agencyId: viewer?.agency?.id ?? null, userId: viewer?.user.id ?? null,
        walletCharged, idempotencyKey: input.idempotencyKey ?? null, orderIds, providerInfo: info,
      });
      await client.query('COMMIT');
      void notifyBooking(booking);
      const failed = legs.filter((l) => l.error);
      if (failed.length) {
        void sendAdminNotice(`[Rihla] ACTION NEEDED: ${reference} only partly booked`,
          `<p>One flight of <b>${reference}</b> was booked and another failed: ${esc(failed.map((l) => `${l.offer.from}-${l.offer.to} (${l.error})`).join(', '))}. Contact the customer.</p>`);
      }
      return { booking, duplicate: false };
    } catch (e) {
      await client.query('ROLLBACK').catch(() => undefined);
      if (isUniqueViolation(e, 'reference')) continue; // astronomically unlikely, but retry with a new reference
      if (isUniqueViolation(e, 'idem') && input.idempotencyKey) {
        const dup = await bookings.byIdempotencyKey(input.idempotencyKey);
        if (dup) { await reportOrphans(legs, 'duplicate request'); return { booking: dup, duplicate: true }; }
      }
      throw e;
    } finally {
      client.release();
    }
  }
  throw new HttpError(500, 'Could not create a booking reference. Please try again.', 'SERVER_ERROR');
  } catch (e) {
    await reportOrphans(legs, e instanceof Error ? e.message : 'database error');
    throw e;
  }
}

/** Send emails and record the outcome. Safe to call repeatedly (the retry worker does). */
export async function notifyBooking(b: BookingRecord): Promise<boolean> {
  const result = await sendBookingEmails(b);
  await bookings.markEmail(b.id, result).catch((e) => console.error('[mail] could not record result:', e));
  if (!result.adminSent) console.error(`[booking] ${b.reference}: admin email NOT delivered (${result.error}); will retry`);
  return result.adminSent;
}

export async function retryUnsentEmails(): Promise<number> {
  let sent = 0;
  for (const b of await bookings.unsent(20)) {
    // Back off: first retry after ~1 min, then every few minutes.
    const age = Date.now() - new Date(b.createdAt).getTime();
    if (b.emailAttempts > 0 && age < Math.min(b.emailAttempts, 10) * 60_000) continue;
    if (await notifyBooking(b)) sent++;
  }
  return sent;
}

// ---------- status changes ----------
export interface Actor { name: string; admin: boolean }

export async function changeStatus(reference: string, status: 'confirmed' | 'ticketed' | 'cancelled', actor: Actor): Promise<BookingRecord> {
  const client = await needPool().connect();
  let before: BookingRecord | null = null;
  try {
    await client.query('BEGIN');
    const cur = await client.query('SELECT * FROM fly4all_bookings WHERE reference = $1 FOR UPDATE', [reference.toUpperCase()]);
    if (!cur.rowCount) throw new HttpError(404, 'Booking not found', 'NOT_FOUND');
    before = await bookings.byRef(reference);
    if (!before) throw new HttpError(404, 'Booking not found', 'NOT_FOUND');
    if (before.status === status) { await client.query('ROLLBACK'); return before; }
    // Cancelled is final: the wallet was refunded.
    if (before.status === 'cancelled') throw new HttpError(409, 'This booking is cancelled. Create a new booking instead.', 'BOOKING_CANCELLED');
    if (status === 'cancelled') {
      if (before.orderIds.length && !actor.admin) {
        // Neither provider can cancel a completed reservation through its API, so no automatic refund.
        throw new HttpError(409, 'Your seat is already reserved. Contact us to cancel or refund it.', 'CONTACT_SUPPORT');
      }
      if (before.status === 'ticketed' && !actor.admin) {
        throw new HttpError(409, 'This booking is already ticketed. Please contact support to change it.', 'ALREADY_TICKETED');
      }
      if (before.walletCharged > 0 && !before.walletRefunded && before.agencyId) {
        await agencies.moveMoney(before.agencyId, before.walletCharged, 'refund', `Cancelled ${before.reference}`, actor.name, client);
        await client.query('UPDATE fly4all_bookings SET wallet_refunded = true WHERE id = $1', [before.id]);
      }
    }
    await client.query(
      `UPDATE fly4all_bookings SET status = $2,
         cancelled_at = CASE WHEN $2 = 'cancelled' THEN now() ELSE cancelled_at END,
         ticketed_at  = CASE WHEN $2 = 'ticketed'  THEN now() ELSE ticketed_at END
       WHERE id = $1`, [before.id, status],
    );
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
  const after = (await bookings.byRef(reference))!;
  if (status === 'cancelled' && after.orderIds.length) {
    void sendAdminNotice(
      `[Rihla] Cancel at the provider: ${after.reference}`,
      `<p>Booking <b>${after.reference}</b> (${after.offer.from} → ${after.offer.to}, ${after.offer.departDate}) was cancelled by ${esc(actor.name)}.</p><p>Cancel it in the provider panel: ${esc(after.orderIds.map((id, i) => `${after.providerInfo.providers?.[i] ?? 'shati'} ${id}`).join(', '))}.</p>`,
    );
  }
  return after;
}

/** Shati asks for 10 minutes between Info calls; a SafarAra booking still in progress is checked every run. */
const dueForCheck = (b: BookingRecord) => {
  const age = Date.now() - Date.parse(b.providerInfo.checkedAt ?? '1970-01-01');
  const failures = b.providerInfo.failures ?? 0;
  if (failures) return age >= Math.min(60, 5 * 2 ** (failures - 1)) * 60_000; // 5, 10, 20, 40, then 60 minutes
  const waiting = b.providerInfo.statuses?.some((s, i) => b.providerInfo.providers?.[i] === 'safarara' && s !== 'BOOK_SUCCESS');
  return age >= (waiting ? 50_000 : 10 * 60_000);
};

/** A provider that keeps answering "no such order" will not change its mind: stop asking after this many times. */
const MAX_NOT_FOUND = 3;

/** A failed check must be remembered too, or the same order is requested again on every run. */
async function recordFailedCheck(b: BookingRecord, e: unknown): Promise<void> {
  const notFound = e instanceof HttpError && (e.extra as { httpStatus?: number } | undefined)?.httpStatus === 404;
  const failures = (b.providerInfo.failures ?? 0) + 1;
  const lookupStopped = notFound && failures >= MAX_NOT_FOUND;
  await bookings.setProviderInfo(b.id, {
    providers: [], statuses: [], pnrs: [], etickets: [], pdfUrls: [], problem: false,
    ...b.providerInfo, failures, lookupStopped, checkedAt: new Date().toISOString(),
  });
  if (lookupStopped) {
    await sendAdminNotice(
      `[Rihla] ACTION NEEDED: order not found for ${b.reference}`,
      `<p>The provider has no record of order(s) <b>${esc(b.orderIds.join(', '))}</b> for booking <b>${b.reference}</b>. Automatic checks have stopped. Check in the provider panel whether a ticket was issued and contact the customer.</p>`,
    );
  }
}

/** Refresh PNR/e-ticket details, mark issued bookings as ticketed and flag orders a provider dropped. */
export async function pollOrders(opts: { force?: boolean } = {}): Promise<number> {
  let upgraded = 0;
  for (const b of await bookings.awaitingTickets(50)) {
    if (b.providerInfo.lookupStopped || (!opts.force && !dueForCheck(b))) continue;
    try {
      const names = b.orderIds.map((_, i) => b.providerInfo.providers?.[i] ?? 'shati');
      const states: OrderState[] = [];
      for (let i = 0; i < b.orderIds.length; i++) states.push(await providers[names[i]].status(b.orderIds[i]));
      const info = providerInfoOf(names, states);
      await bookings.setProviderInfo(b.id, info);
      if (info.problem && !b.providerInfo.problem) {
        await sendAdminNotice(
          `[Rihla] ACTION NEEDED: provider problem ${b.reference}`,
          `<p>Booking <b>${b.reference}</b>: ${esc(states.map((s, i) => `${names[i]} ${b.orderIds[i]} = ${s.status}`).join(', '))}. Contact the customer.</p>`,
        );
      }
      const issued = states.every((s) => s.outcome === 'done' && (s.pnrs.length || s.etickets.length));
      if (issued && await bookings.setTicketed(b.id)) {
        upgraded++;
        await sendTicketEmail({ ...b, status: 'ticketed', providerInfo: info });
      }
    } catch (e) {
      console.error(`[orders] status check failed for ${b.reference}:`, e instanceof Error ? e.message : e);
      await recordFailedCheck(b, e).catch((err) => console.error('[orders] could not record the failed check:', err));
    }
  }
  return upgraded;
}
