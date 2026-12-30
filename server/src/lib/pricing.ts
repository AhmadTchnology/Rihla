import type { PaxCounts, Viewer } from '../types';

export const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

export const travelers = (p: PaxCounts): number => p.adults + p.children + p.infants;

export interface PriceQuote {
  /** Wholesale total (never sent to customers). */
  base: number;
  publicTotal: number;
  total: number;
  /** Average per traveler, for display only. `total` is what is charged. */
  perPerson: number;
  publicPerPerson: number;
  markupPercent: number;
  discountPercent: number;
}

/**
 * The single place where a Shati fare becomes a customer price. `legs` are the wholesale totals of each flight
 * for the whole passenger mix. Rounding is per leg, so the leg prices shown in search add up to the charge.
 */
export function quote(legs: number[], markupPercent: number, discountPercent: number, pax: PaxCounts): PriceQuote {
  const publicLegs = legs.map((b) => round2(b * (1 + markupPercent / 100)));
  const publicTotal = round2(publicLegs.reduce((a, b) => a + b, 0));
  const total = round2(publicLegs.reduce((a, b) => a + round2(b * (1 - discountPercent / 100)), 0));
  const n = Math.max(1, travelers(pax));
  return {
    base: round2(legs.reduce((a, b) => a + b, 0)),
    publicTotal, total,
    perPerson: round2(total / n), publicPerPerson: round2(publicTotal / n),
    markupPercent, discountPercent,
  };
}

export const agencyDiscountFor = (viewer?: Viewer): number =>
  viewer?.user.role === 'agency' && viewer.agency?.status === 'active' ? viewer.agency.discountPct : 0;
