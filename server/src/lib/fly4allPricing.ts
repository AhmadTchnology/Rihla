import type { Viewer } from '../types';

export interface PaxCounts { adults: number; children: number; infants: number }

export const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

/** Adults and children are priced at the adult fare. Infants are not priced online (confirmed by the team). */
export const payingPax = (p: PaxCounts): number => p.adults + p.children;

export interface PriceQuote {
  /** Raw Fly4all fare for all paying travelers (never sent to customers). */
  base: number;
  /** After the admin raise, before any agency discount. */
  publicTotal: number;
  /** What this viewer pays. */
  total: number;
  perPerson: number;
  publicPerPerson: number;
  markupPercent: number;
  discountPercent: number;
}

/**
 * The single place where a Fly4all fare becomes a customer price. Rounding happens per person first so
 * "price per traveler x travelers" always equals the total the customer is shown and charged.
 * `legs` are the one-adult base fares of each flight in the trip (outbound, then return); the raise is applied per
 * flight so each leg's displayed price adds up exactly to the trip total.
 */
export function quote(legs: number[], markupPercent: number, discountPercent: number, pax: PaxCounts): PriceQuote {
  const n = payingPax(pax);
  const baseLegs = legs.reduce((a, b) => a + b, 0);
  const publicPerPerson = round2(legs.reduce((sum, b) => sum + round2(b * (1 + markupPercent / 100)), 0));
  const perPerson = round2(publicPerPerson * (1 - discountPercent / 100));
  return {
    base: round2(baseLegs * n),
    publicTotal: round2(publicPerPerson * n),
    total: round2(perPerson * n),
    perPerson,
    publicPerPerson,
    markupPercent,
    discountPercent,
  };
}

/**
 * Shati API prices the whole passenger mix (adults, children and infants) directly, so the wholesale
 * total comes from the provider rather than `legs * payingPax`. Applies the same admin raise and agency
 * discount, with per-traveler rounding so displayed prices add up exactly.
 */
export function quoteShatiBase(baseTotal: number, markupPercent: number, discountPercent: number, pax: PaxCounts): PriceQuote {
  const n = Math.max(1, pax.adults + pax.children + pax.infants);
  const base = round2(baseTotal);
  const publicPerPerson = round2((base / n) * (1 + markupPercent / 100));
  const perPerson = round2(publicPerPerson * (1 - discountPercent / 100));
  return {
    base,
    publicTotal: round2(publicPerPerson * n),
    total: round2(perPerson * n),
    perPerson,
    publicPerPerson,
    markupPercent,
    discountPercent,
  };
}

export const agencyDiscountFor = (viewer?: Viewer): number =>
  viewer?.user.role === 'agency' && viewer.agency?.status === 'active' ? viewer.agency.discountPct : 0;
