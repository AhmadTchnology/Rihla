import { randomInt } from 'crypto';
import { z } from 'zod';
import { agencies } from '../db/agencies';
import { bookings, type BookingPassenger, type BookingRecord, type OfferSnapshot } from '../db/fly4allBookings';
import { getPricingSettings } from '../db/settings';
import { needPool } from '../db/users';
import { currentOffer } from './fly4allSearch';
import { agencyDiscountFor, payingPax, quote, type PaxCounts } from './fly4allPricing';
import { HttpError } from './errors';
import { sendAdminNotice, sendBookingEmails } from './mailer';
import type { StoredOffer } from '../scrapers/fly4all/cache';
import type { Viewer } from '../types';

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
  nationality: z.string().trim().min(2).max(40),
});

export const createBookingSchema = z.object({
  offerId: z.string().min(8).max(64),
  returnOfferId: z.string().min(8).max(64).optional(),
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
  const { fetchedAt: _f, expiresAt: _e, ...rest } = o;
  return rest;
};

/** Resolve the offers of a trip, re-checking stale fares against Fly4all. */
export async function resolveTrip(offerId: string, returnOfferId?: string) {
  const outbound = await currentOffer(offerId);
  if (!outbound) throw new HttpError(409, 'This flight is no longer available. Search again to see current fares.', 'OFFER_GONE');
  let inbound: StoredOffer | null = null;
  if (returnOfferId) {
    inbound = await currentOffer(returnOfferId);
    if (!inbound) throw new HttpError(409, 'The return flight is no longer available. Search again to see current fares.', 'OFFER_GONE');
    if (inbound.from !== outbound.to || inbound.to !== outbound.from) throw new HttpError(400, 'The return flight must go the other way', 'BAD_TRIP');
    if (inbound.departDate < outbound.departDate) throw new HttpError(400, 'The return flight is before the outbound flight', 'BAD_TRIP');
  }
  if (outbound.currency !== 'USD' || (inbound && inbound.currency !== 'USD')) {
    throw new HttpError(409, 'This fare cannot be booked online', 'OFFER_EXPIRED');
  }
  return { outbound, inbound };
}

/** Price a resolved trip for a viewer (admin raise, then the agency discount if the viewer is an active agency). */
export async function quoteTrip(trip: { outbound: StoredOffer; inbound: StoredOffer | null }, pax: PaxCounts, viewer?: Viewer) {
  const settings = await getPricingSettings();
  return quote([trip.outbound.price, ...(trip.inbound ? [trip.inbound.price] : [])], settings.flightsAdjustPct, agencyDiscountFor(viewer), pax);
}

function isUniqueViolation(e: unknown, constraintHint: string): boolean {
  const err = e as { code?: string; constraint?: string };
  return err?.code === '23505' && (err.constraint ?? '').includes(constraintHint);
}

export async function createBooking(input: CreateBookingInput, viewer?: Viewer): Promise<{ booking: BookingRecord; duplicate: boolean }> {
  if (input.idempotencyKey) {
    const dup = await bookings.byIdempotencyKey(input.idempotencyKey);
    if (dup) return { booking: dup, duplicate: true };
  }
  const isAgency = viewer?.user.role === 'agency' && viewer.agency?.status === 'active';
  if (input.payment === 'wallet' && !isAgency) {
    throw new HttpError(403, 'Wallet payment is available to active agency accounts only', 'AGENCY_NOT_ACTIVE');
  }

  const { outbound, inbound } = await resolveTrip(input.offerId, input.returnOfferId);
  const pax = validatePassengers(input.passengers, outbound.departDate, inbound?.departDate ?? outbound.departDate, !!isAgency);
  const q = await quoteTrip({ outbound, inbound }, pax, viewer);
  if (Math.abs(q.total - input.expectedTotal) > 0.01) {
    throw new HttpError(409, 'The price changed since you searched', 'PRICE_CHANGED', { newTotal: q.total, previousTotal: input.expectedTotal });
  }

  const snapshot: OfferSnapshot = { ...snapshotOf(outbound), ...(inbound ? { inbound: snapshotOf(inbound) } : {}) };
  const passengers: BookingPassenger[] = input.passengers.map((p) => ({ ...p }));
  const by = viewer?.user.name ?? 'guest';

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
        walletCharged, idempotencyKey: input.idempotencyKey ?? null,
      });
      await client.query('COMMIT');
      void notifyBooking(booking);
      return { booking, duplicate: false };
    } catch (e) {
      await client.query('ROLLBACK').catch(() => undefined);
      if (isUniqueViolation(e, 'reference')) continue; // astronomically unlikely, but retry with a new reference
      if (isUniqueViolation(e, 'idem') && input.idempotencyKey) {
        const dup = await bookings.byIdempotencyKey(input.idempotencyKey);
        if (dup) return { booking: dup, duplicate: true };
      }
      throw e;
    } finally {
      client.release();
    }
  }
  throw new HttpError(500, 'Could not create a booking reference. Please try again.', 'SERVER_ERROR');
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
    if (status === 'cancelled') {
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
  if (status === 'cancelled' && !actor.admin) {
    void sendAdminNotice(
      `[Rihla] Booking cancelled by customer ${after.reference}`,
      `<p>Booking <b>${after.reference}</b> (${after.offer.from} → ${after.offer.to}, ${after.offer.departDate}) was cancelled by ${actor.name}.${after.walletCharged > 0 ? ' The agency wallet was refunded.' : ''}</p><p>If it was already booked on Fly4all, cancel it there too.</p>`,
    );
  }
  return after;
}

export { payingPax };
