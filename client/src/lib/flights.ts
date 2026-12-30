import { ApiError, api, qs } from './api';
import type { BookingView, FareLeg, FareList, Segment } from './types';

export interface ServerOffer {
  id: string; airline: string | null; airlineLogo: string | null; flightNumbers: string[]; from: string; to: string;
  departAt: string | null; arriveAt: string | null; durationMinutes: number | null; stops: number | null; via?: string[];
  price: number; publicPrice: number; segments?: Segment[]; baggage?: string | null; seatsLeft?: number | null;
  fareName?: string | null; refundable?: boolean | null; requiresNationalId?: boolean; hasFareOptions?: boolean;
}
interface FaresResponse {
  status: 'fresh' | 'searching'; retryAfterMs?: number;
  from: string; to: string; date: string; fetchedAt: string; agencyRate: boolean;
  offers: ServerOffer[]; dateStrip: { date: string; price: number | null }[];
}

export const toLeg = (o: ServerOffer, date: string): FareLeg => ({
  id: o.id, from: o.from, to: o.to, date, airline: o.airline, airlineLogo: o.airlineLogo, flightNos: o.flightNumbers ?? [],
  departAt: o.departAt, arriveAt: o.arriveAt, durationMin: o.durationMinutes, stops: o.stops, via: o.via ?? [],
  price: o.price, publicPrice: o.publicPrice ?? o.price,
  segments: o.segments ?? [], baggage: o.baggage ?? null, seatsLeft: o.seatsLeft ?? null,
  fareName: o.fareName, refundable: o.refundable, requiresNationalId: o.requiresNationalId, hasFareOptions: o.hasFareOptions,
});

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('Aborted', 'AbortError')); }, { once: true });
});

export interface FareQuery { from: string; to: string; date: string; adults: number; children: number; infants: number }

/** Search one direction for these travelers, polling while the live search runs (up to ~2 minutes). */
export async function fetchFares(p: FareQuery, opts: { signal?: AbortSignal; onSearching?: () => void } = {}): Promise<FareList> {
  const deadline = Date.now() + 120_000;
  for (;;) {
    const r = await api.get<FaresResponse>(`/flights?${qs({ ...p })}`, { signal: opts.signal });
    if (r?.status === 'searching') {
      opts.onSearching?.();
      if (Date.now() > deadline) throw new ApiError('Search timed out', 504, 'SEARCH_UNAVAILABLE');
      await sleep(r.retryAfterMs ?? 3000, opts.signal);
      continue;
    }
    if (r?.status !== 'fresh' || !Array.isArray(r.offers)) throw new ApiError('Invalid response from the booking service', 502, 'BAD_RESPONSE');
    return {
      from: r.from, to: r.to, date: r.date, fetchedAt: r.fetchedAt, agencyRate: !!r.agencyRate,
      offers: r.offers.map((o) => toLeg(o, r.date)), dateStrip: r.dateStrip ?? [],
    };
  }
}

export interface Quote { total: number; perPerson: number; publicTotal: number; publicPerPerson: number; agencyRate: boolean; requiresNationalId?: boolean; canBookOnline?: boolean }

export const quoteTrip = (b: { offerId: string; returnOfferId?: string; adults: number; children: number; infants: number }) =>
  api.post<Quote>('/flights/quote', b);

export interface BookInput {
  offerId: string; returnOfferId?: string; expectedTotal: number; idempotencyKey: string;
  passengers: Array<{ type: 'adult' | 'child' | 'infant'; title: string; firstName: string; lastName: string; dob: string; passport: string; passportExpiry: string; nationality: string; nationalId?: string }>;
  contact: { name: string; email: string; phone: string };
  payment: 'office' | 'bank' | 'zaincash' | 'qicard' | 'fastpay' | 'wallet';
}
export const bookTrip = (b: BookInput) => api.post<BookingView & { duplicate: boolean }>('/flights/book', b);

export const trackBooking = (ref: string, email?: string) =>
  api.get<BookingView>(`/flights/bookings/${encodeURIComponent(ref)}${email ? `?${qs({ email })}` : ''}`);
