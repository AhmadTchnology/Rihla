import { ApiError, api, qs } from './api';
import type { BookingView, FareLeg, FareList } from './types';

interface ServerOffer {
  id: string; airline: string | null; airlineLogo: string | null; flightNumbers: string[]; from: string; to: string;
  departAt: string | null; arriveAt: string | null; durationMinutes: number | null; stops: number | null; via?: string[];
  price: number; publicPrice: number;
}
interface FaresResponse {
  status: 'fresh' | 'stale' | 'searching'; stale?: boolean; refreshing?: boolean; retryAfterMs?: number;
  from: string; to: string; date: string; fetchedAt: string; agencyRate: boolean;
  offers: ServerOffer[]; dateStrip: { date: string; price: number | null }[];
}

const toLeg = (o: ServerOffer, date: string): FareLeg => ({
  id: o.id, from: o.from, to: o.to, date, airline: o.airline, airlineLogo: o.airlineLogo, flightNos: o.flightNumbers ?? [],
  departAt: o.departAt, arriveAt: o.arriveAt, durationMin: o.durationMinutes, stops: o.stops, via: o.via ?? [],
  price: o.price, publicPrice: o.publicPrice ?? o.price,
});

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('Aborted', 'AbortError')); }, { once: true });
});

/**
 * Search fares for one direction. The server answers immediately from its cache, or while it is still fetching
 * live fares it answers "searching": we poll until it has them (up to ~2 minutes). Stale fares that are being
 * refreshed are handed to `onStale` first so the page is not blank.
 */
export async function fetchFares(
  p: { from: string; to: string; date: string },
  opts: { signal?: AbortSignal; onStale?: (r: FareList) => void; onSearching?: () => void } = {},
): Promise<FareList> {
  const deadline = Date.now() + 120_000;
  let staleSent = false, staleRounds = 0;
  for (;;) {
    const r = await api.get<FaresResponse>(`/fly4all/flights?${qs(p)}`, { signal: opts.signal });
    if (!r || !['fresh', 'stale', 'searching'].includes(r.status) || !Array.isArray(r.offers)) {
      throw new ApiError('Invalid response from the booking service', 502, 'BAD_RESPONSE');
    }
    if (r.status === 'searching') {
      opts.onSearching?.();
      if (Date.now() > deadline) throw new ApiError('Search timed out', 504, 'SEARCH_UNAVAILABLE');
      await sleep(r.retryAfterMs ?? 3000, opts.signal);
      continue;
    }
    const list: FareList = {
      from: r.from, to: r.to, date: r.date, fetchedAt: r.fetchedAt, stale: !!r.stale, agencyRate: !!r.agencyRate,
      offers: r.offers.map((o) => toLeg(o, r.date)), dateStrip: r.dateStrip ?? [],
    };
    if (r.refreshing && r.stale && staleRounds < 6 && Date.now() < deadline) {
      if (!staleSent) { opts.onStale?.(list); staleSent = true; }
      staleRounds++;
      await sleep(4000, opts.signal);
      continue;
    }
    return list;
  }
}

export interface Quote { total: number; perPerson: number; publicTotal: number; publicPerPerson: number; agencyRate: boolean; infantsNotPriced: boolean }

export const quoteTrip = (b: { offerId: string; returnOfferId?: string; adults: number; children: number; infants: number }) =>
  api.post<Quote>('/fly4all/quote', b);

export interface BookInput {
  offerId: string; returnOfferId?: string; expectedTotal: number; idempotencyKey: string;
  passengers: Array<{ type: 'adult' | 'child' | 'infant'; title: string; firstName: string; lastName: string; dob: string; passport: string; passportExpiry: string; nationality: string }>;
  contact: { name: string; email: string; phone: string };
  payment: 'office' | 'bank' | 'zaincash' | 'qicard' | 'fastpay' | 'wallet';
}
export const bookTrip = (b: BookInput) => api.post<BookingView & { duplicate: boolean }>('/fly4all/book', b);

export const trackBooking = (ref: string, email?: string) =>
  api.get<BookingView>(`/fly4all/bookings/${encodeURIComponent(ref)}${email ? `?${qs({ email })}` : ''}`);
