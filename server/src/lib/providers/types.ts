import type { FlightOffer, PaxCounts, ProviderName, SearchParams } from '../../types';
import { HttpError } from '../errors';

export type Rates = Record<string, number>;

export interface Traveler {
  type: 'adult' | 'child' | 'infant';
  title: string;
  firstName: string;
  lastName: string;
  dob: string;
  passport: string;
  passportExpiry: string;
  nationality: string;
  nationalId?: string;
}
export interface Contact { name: string; email: string; phone: string }

export interface OrderState {
  status: string;
  /** done = the provider accepted it. failed = it will not happen. pending = still processing. */
  outcome: 'done' | 'pending' | 'failed';
  pnrs: string[];
  etickets: string[];
  pdfUrls: string[];
}

/** A provider-side booking that has not spent money yet. */
export interface Prepared {
  orderId: string;
  /** Spend the provider wallet. Throws only when the provider definitely did not book. */
  commit(): Promise<OrderState>;
  /** Best effort release of an uncommitted order. */
  release(): Promise<void>;
}

/** The provider asks a different amount than the offer we priced (in the provider's own currency). */
export class PriceChanged extends Error {
  constructor(public amount: string, public currency: string) { super('Provider price changed'); }
}

export interface Provider {
  name: ProviderName;
  configured(): boolean;
  supports(pax: PaxCounts): boolean;
  search(p: SearchParams, pax: PaxCounts, rates: Rates): Promise<FlightOffer[]>;
  prepare(offer: FlightOffer, contact: Contact, travelers: Traveler[]): Promise<Prepared>;
  status(orderId: string): Promise<OrderState>;
  wallet(): Promise<{ balance: string; currency: string }>;
}

/** Convert a provider amount to USD. `rates` holds units of each currency per 1 USD. */
export function toUsd(amount: number, currency: string, rates: Rates): number | null {
  const rate = currency === 'USD' ? 1 : rates[currency];
  return rate > 0 ? Math.round((amount / rate) * 100) / 100 : null;
}

export const gone = () => new HttpError(409, 'This flight is no longer available. Search again to see current fares.', 'OFFER_GONE');
export const noFunds = () => new HttpError(503, 'We cannot issue this ticket right now. Please contact us.', 'PROVIDER_FUNDS');
/** True when we cannot know whether the provider acted on a request. */
export const unknownOutcome = (e: unknown) => e instanceof HttpError && (e.code === 'PROVIDER_UNAVAILABLE' || e.status === 502 && /^HTTP_5|^500$/.test(e.code ?? ''));
export const minutesBetween = (a: string | null, b: string | null): number =>
  a && b ? Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 60_000)) : 0;
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Local airport time as "YYYY-MM-DDTHH:MM:SSZ" (the UI slices the string, it never converts zones). */
export const localIso = (s?: string | null): string | null => {
  const m = s?.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::(\d{2}))?/);
  return m ? `${m[1]}T${m[2]}:${m[3] ?? '00'}Z` : null;
};
/** Both APIs may send a bare number ("900"); show it with the airline code ("W5900"). */
export const flightNo = (code: string | null | undefined, number: string | null | undefined): string | null =>
  number ? (code && /^\d+$/.test(number) ? `${code}${number}` : number) : null;
