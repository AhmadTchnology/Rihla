import { HttpError } from '../errors';
import { nationalityIso2 } from '../countries';
import type { FlightOffer, PaxCounts, SearchParams, Segment } from '../../types';
import {
  PriceChanged, flightNo, gone, localIso, minutesBetween, noFunds, sleep, toUsd, unknownOutcome,
  type Contact, type OrderState, type Prepared, type Provider, type Rates, type Traveler,
} from './types';

/**
 * Shati Flight API (http://docs.shati.net/). Base URLs: https://core.shati.net/api (production),
 * https://sandbox.shati.net/api. Search -> Pre-Reserve (no money) -> Reserve (books) -> Info until PNR/e-ticket.
 * An offer_id is bound to the searched passengers and lives 15 minutes. A completed reservation cannot be
 * cancelled through the API.
 */

const BASE = () => (process.env.SHATI_API_BASE_URL || 'https://sandbox.shati.net/api').replace(/\/+$/, '');
const TIMEOUT_MS = () => Number(process.env.SHATI_TIMEOUT_MS ?? 45_000);

interface ShatiEnvelope<T> { code?: string | number; message?: string; data: T; meta?: unknown }

function fail(status: number, body: any): never {
  const code = body?.code ? String(body.code) : `HTTP_${status}`;
  const message = body?.message || `Shati API error (${status})`;
  const meta = body?.meta && typeof body.meta === 'object' && !Array.isArray(body.meta) ? body.meta : undefined;
  if (status === 401 || status === 403) throw new HttpError(502, 'Flight provider authentication failed', 'PROVIDER_AUTH');
  if (status === 429) throw new HttpError(503, 'Flight provider is busy. Please try again shortly.', 'PROVIDER_BUSY');
  throw new HttpError(status >= 500 ? 502 : 400, message, code, { meta, fields: status === 422 ? body?.data : undefined, httpStatus: status });
}

async function shati<T>(path: string, init: RequestInit = {}): Promise<T> {
  const key = process.env.SHATI_API_KEY;
  if (!key) throw new HttpError(503, 'Flight search is not configured (set SHATI_API_KEY)', 'PROVIDER_NOT_CONFIGURED');
  let res: Response;
  let text: string;
  try {
    res = await fetch(`${BASE()}${path}`, {
      ...init,
      headers: { accept: 'application/json', 'content-type': 'application/json', authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(TIMEOUT_MS()),
    });
    text = await res.text();
  } catch {
    throw new HttpError(502, 'Could not reach the flight provider. Please try again.', 'PROVIDER_UNAVAILABLE');
  }
  let body: ShatiEnvelope<T> | null = null;
  try { body = text ? JSON.parse(text) : null; } catch { /* non-JSON response */ }
  if (!res.ok) fail(res.status, body);
  if (!body || typeof body !== 'object') throw new HttpError(502, 'The flight provider sent an unreadable response', 'PROVIDER_ERROR');
  if (body.code && String(body.code) !== '200') fail(400, body);
  return body.data;
}

interface ShatiAirport { name?: string; iata_code?: string; city?: { name?: string; iata_code?: string } }
export interface ShatiSegment {
  departure_date_time: string;
  arrival_date_time: string;
  cabin_type?: string;
  class?: string;
  aircraft_type?: string;
  airline?: { name?: string; iata_code?: string; logo?: string | null };
  origin_airport?: ShatiAirport;
  destination_airport?: ShatiAirport;
  flight_duration?: number;
  flight_number?: string;
  remaining_seats?: number;
  baggage?: string;
}
export interface ShatiOffer {
  offer_id: string;
  prices?: { adult_total?: string; total?: string; currency_code?: string };
  directions?: Array<{ type?: string; segments?: ShatiSegment[] }>;
}

/** These picks mean the whole city (all its airports); any other code is searched as that exact airport. */
const CITY_SEARCH: Record<string, string> = { IKA: 'THR', THR: 'THR', IST: 'IST', DXB: 'DXB' };
const place = (code: string) => (CITY_SEARCH[code] ? { code: CITY_SEARCH[code], type: 'city' } : { code, type: 'airport' });

export function mapShatiOffer(o: ShatiOffer, p: SearchParams, pax: PaxCounts, rates: Rates = {}): FlightOffer | null {
  const raw = o.directions?.[0]?.segments ?? [];
  if (!o.offer_id || !raw.length) return null;
  const travelers = pax.adults + pax.children + pax.infants;
  // `total` covers the whole passenger mix. `adult_total` only stands in for a lone adult.
  const native = o.prices?.total ?? (travelers === 1 ? o.prices?.adult_total : undefined);
  const currency = String(o.prices?.currency_code || '').toUpperCase();
  if (!(Number(native) > 0)) return null;
  const price = toUsd(Number(native), currency, rates);
  if (price === null) { console.warn(`[shati] no USD rate for ${currency}: set it in Admin > Pricing`); return null; }

  const segments: Segment[] = raw.map((s) => ({
    from: s.origin_airport?.iata_code || p.from,
    fromName: s.origin_airport?.name ?? null,
    to: s.destination_airport?.iata_code || p.to,
    toName: s.destination_airport?.name ?? null,
    departAt: localIso(s.departure_date_time),
    arriveAt: localIso(s.arrival_date_time),
    durationMinutes: Number(s.flight_duration) || null,
    flightNumber: flightNo(s.airline?.iata_code, s.flight_number),
    airline: s.airline?.name || s.airline?.iata_code || null,
    airlineCode: s.airline?.iata_code ?? null,
    cabin: s.cabin_type ?? null,
    fareClass: s.class ?? null,
    aircraft: s.aircraft_type ?? null,
    baggage: s.baggage ?? null,
  }));
  const seats = raw.map((s) => s.remaining_seats).filter((n): n is number => typeof n === 'number');
  const seatsLeft = seats.length ? Math.min(...seats) : null;
  if (seatsLeft !== null && seatsLeft < pax.adults + pax.children) return null;

  // Flight times plus layovers. A layover compares two local times at the same airport, so it is exact.
  let duration = 0;
  let known = true;
  segments.forEach((s, i) => {
    if (s.durationMinutes) duration += s.durationMinutes; else known = false;
    if (i) duration += minutesBetween(segments[i - 1].arriveAt, s.departAt);
  });

  return {
    id: `shati_${o.offer_id}`,
    provider: 'shati',
    providerAmount: String(native),
    providerCurrency: currency,
    airline: segments[0].airline,
    airlineLogo: raw[0].airline?.logo ?? null,
    flightNumbers: segments.map((s) => s.flightNumber).filter((v): v is string => !!v),
    from: p.from,
    to: p.to,
    departAt: segments[0].departAt,
    arriveAt: segments[segments.length - 1].arriveAt,
    durationMinutes: known ? duration : null,
    stops: segments.length - 1,
    via: segments.slice(0, -1).map((s) => s.to),
    price,
    currency: 'USD',
    segments,
    baggage: [...new Set(segments.map((s) => s.baggage).filter(Boolean))].join(' / ') || null,
    seatsLeft,
  };
}

/** Shati's Search bucket is 10 requests per minute. */
const SEARCH_GAP_MS = () => Number(process.env.SHATI_SEARCH_GAP_MS ?? 6_200);
let lastSearchAt = 0;
let searchQueue: Promise<unknown> = Promise.resolve();

function throttled<T>(fn: () => Promise<T>): Promise<T> {
  const job = searchQueue.then(async () => {
    const gap = lastSearchAt + SEARCH_GAP_MS() - Date.now();
    if (gap > 0) await new Promise((r) => setTimeout(r, gap));
    lastSearchAt = Date.now();
    return fn();
  });
  searchQueue = job.catch(() => undefined);
  return job;
}

async function search(p: SearchParams, pax: PaxCounts, rates: Rates): Promise<FlightOffer[]> {
  const body = {
    trip_type: 'one_way',
    cabin_type: 'economy',
    passengers: { adult: pax.adults, child: pax.children, infant: pax.infants },
    directions: [{ origin: place(p.from).code, origin_type: place(p.from).type, destination: place(p.to).code, destination_type: place(p.to).type, date: p.date }],
  };
  const data = await throttled(() => shati<ShatiOffer[]>('/v1/client/booking/flight/search', { method: 'POST', body: JSON.stringify(body) }));
  if (!Array.isArray(data)) throw new HttpError(502, 'The flight provider sent an unreadable response', 'PROVIDER_ERROR');
  return data.map((o) => mapShatiOffer(o, p, pax, rates)).filter((o): o is FlightOffer => !!o);
}

export interface ShatiOrder {
  id: string;
  status: string;
  total_price?: string;
  currency_code?: string;
  pdf_url?: string;
  directions?: Array<{ pnr?: string | null; tickets?: Array<{ e_ticket_number?: string | null; pdf_url?: string }> }>;
}

const FAILED = ['failed_provider', 'failed_validation', 'failed_price_change', 'failed_seat_limit', 'failed_system', 'expired', 'cancelled', 'refunded', 'void'];
const DONE = ['booked', 'confirmed', 'partial'];

function toState(o: ShatiOrder): OrderState {
  const directions = o.directions ?? [];
  return {
    status: o.status,
    outcome: FAILED.includes(o.status) ? 'failed' : DONE.includes(o.status) ? 'done' : 'pending',
    pnrs: directions.map((d) => d.pnr).filter((v): v is string => !!v),
    etickets: directions.flatMap((d) => d.tickets ?? []).map((t) => t.e_ticket_number).filter((v): v is string => !!v),
    pdfUrls: o.pdf_url ? [o.pdf_url] : [],
  };
}

const post = (path: string, body: unknown) => shati<ShatiOrder>(`/v1/client/booking/flight${path}`, { method: 'POST', body: JSON.stringify(body) });
const info = (id: string) => shati<ShatiOrder>(`/v1/client/booking/flight/orders/${encodeURIComponent(id)}`, { method: 'GET' });

/** Turn Shati business codes (docs: Flight > Error List) into errors the checkout understands. */
function translate(e: unknown): never {
  if (!(e instanceof HttpError)) throw e;
  const meta = (e.extra as { meta?: { total?: string; currency_code?: string } } | undefined)?.meta;
  const code = e.code ?? '';
  if (code === '1020010' && Number(meta?.total) > 0) throw new PriceChanged(String(meta!.total), String(meta!.currency_code || '').toUpperCase());
  if (['1020009', '1110001', '1110002', '1110003', '1110004', '1110005'].includes(code)) throw gone();
  if (code === '0720001') throw noFunds();
  if (code === '1020026') throw new HttpError(409, 'A reservation already exists for one of these passengers. Please contact us.', 'DUPLICATE_PASSENGER');
  if (['422', '1020006', '1020011', '1020014', '1020018', '1020023', '1020024', '1110006'].includes(code)) throw new HttpError(400, e.message, 'BAD_PASSENGER');
  throw e;
}

async function prepare(offer: FlightOffer, contact: Contact, travelers: Traveler[]): Promise<Prepared> {
  // Validate before creating anything at Shati.
  const passengers = travelers.map((p) => {
    const iso = nationalityIso2(p.nationality);
    if (!iso) throw new HttpError(400, `${p.firstName} ${p.lastName}: choose a valid nationality`, 'BAD_NATIONALITY');
    return {
      type: p.type, first_name: p.firstName, last_name: p.lastName,
      gender: p.title === 'MR' || p.title === 'MSTR' ? 'male' : 'female',
      birthday: p.dob, nationality: iso, passport_number: p.passport,
      passport_expire_date: p.passportExpiry, passport_issue_country: iso,
    };
  });
  const offerId = offer.id.replace(/^shati_/, '');
  const price = { total_price: offer.providerAmount, currency_code: offer.providerCurrency };
  const pre = await post('/pre-reserve', { offer_id: offerId, ...price }).catch(translate);
  if (!pre?.id) throw new HttpError(502, 'Flight provider did not create an order', 'PROVIDER_ERROR');
  const release = async () => { await shati(`/v1/client/booking/flight/orders/${encodeURIComponent(pre.id)}/expire`, { method: 'POST', body: '{}' }); };
  // Never reserve at a price the customer has not agreed to.
  if (Number(pre.total_price) > 0 && Math.abs(Number(pre.total_price) - Number(offer.providerAmount)) > 0.0005) {
    await release().catch(() => undefined);
    throw new PriceChanged(String(pre.total_price), String(pre.currency_code || offer.providerCurrency));
  }

  return {
    orderId: pre.id,
    release,
    async commit() {
      let order: ShatiOrder;
      try {
        order = await post('/reserve', {
          order_id: pre.id, ...price,
          contact_info: { full_name: contact.name, country_iso2: 'IQ', mobile: contact.phone, email: contact.email },
          passengers,
        });
      } catch (e) {
        if (!unknownOutcome(e)) translate(e);
        // The reply was lost: ask Shati what happened before deciding.
        await sleep(2000);
        const now = await info(pre.id).catch(() => null);
        if (!now) return { status: 'unknown', outcome: 'pending', pnrs: [], etickets: [], pdfUrls: [] };
        if (now.status === 'pending' || now.status === 'passengers_completed') throw e;
        order = now;
      }
      if (order.status === 'price_changed') throw new PriceChanged(String(order.total_price || offer.providerAmount), String(order.currency_code || offer.providerCurrency));
      const state = toState(order);
      if (state.outcome === 'failed') throw new HttpError(502, 'The flight provider could not confirm this fare. Please search again.', 'PROVIDER_DECLINED');
      return state;
    },
  };
}

export const shatiProvider: Provider = {
  name: 'shati',
  configured: () => !!process.env.SHATI_API_KEY,
  // Docs: at most 9 passengers, infants <= adults, and at most 3 children/infants per adult.
  supports: (p) => p.adults + p.children + p.infants <= 9 && p.infants <= p.adults && p.children + p.infants <= p.adults * 3,
  search,
  prepare,
  status: async (id) => toState(await info(id)),
  async wallet() {
    const w = await shati<{ currency_code: string; balance: string }>('/v1/client/finance/wallets/balance', { method: 'GET' });
    return { balance: w.balance, currency: w.currency_code };
  },
};
