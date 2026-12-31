import { randomUUID } from 'crypto';
import { HttpError } from '../errors';
import { nationalityIso2 } from '../countries';
import type { CancellationRule, FlightOffer, PaxCounts, SearchParams, Segment } from '../../types';
import {
  PriceChanged, flightNo, gone, localIso, minutesBetween, noFunds, sleep, toUsd, unknownOutcome,
  type Contact, type OrderState, type Prepared, type Provider, type Rates, type Traveler,
} from './types';

/**
 * SafarAra Flight Connect API (OpenAPI at https://api.safarara.com/connect/scalar).
 * Search (poll while it answers {wait}) -> create request (pre-book, no money) -> book (async, B2B wallet)
 * -> poll the request until BOOK_SUCCESS / BOOK_FAILED. There is no cancel endpoint.
 */

const BASE = () => (process.env.SAFARARA_API_BASE_URL || 'https://api.safarara.com/connect/v1').replace(/\/+$/, '');
const SEARCH_BUDGET_MS = () => Number(process.env.SAFARARA_SEARCH_BUDGET_MS ?? 30_000);
const PREBOOK_BUDGET_MS = () => Number(process.env.SAFARARA_PREBOOK_BUDGET_MS ?? 20_000);
const BOOK_WAIT_MS = () => Number(process.env.SAFARARA_BOOK_WAIT_MS ?? 8_000);
const POLL_MS = () => Number(process.env.SAFARARA_POLL_MS ?? 1_500);

/** After the firewall or rate limiter refuses us, stay quiet for a while: repeating only extends the block. */
let pausedUntil = 0;
let pauseReason: HttpError | null = null;
function pause(ms: number, reason: HttpError): never {
  pausedUntil = Date.now() + ms;
  pauseReason = reason;
  console.error(`[safarara] ${reason.message} Pausing requests for ${Math.round(ms / 1000)}s.`);
  throw reason;
}

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown, idempotencyKey?: string): Promise<T> {
  const key = process.env.SAFARARA_API_KEY;
  if (!key) throw new HttpError(503, 'Flight search is not configured (set SAFARARA_API_KEY)', 'PROVIDER_NOT_CONFIGURED');
  if (Date.now() < pausedUntil && pauseReason) throw pauseReason;
  let res: Response;
  let text: string;
  try {
    res = await fetch(`${BASE()}${path}`, {
      method,
      headers: {
        accept: 'application/json', 'x-api-key': key,
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(Number(process.env.SAFARARA_TIMEOUT_MS ?? 30_000)),
    });
    text = await res.text();
  } catch {
    throw new HttpError(502, 'Could not reach the flight provider. Please try again.', 'PROVIDER_UNAVAILABLE');
  }
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON */ }
  if (!res.ok || json?.ok === false) {
    // The spec says to switch on `code`, never on the HTTP status alone.
    const code = String(json?.code ?? json?.error?.code ?? `HTTP_${res.status}`);
    const message = String(json?.message ?? json?.error?.message ?? `SafarAra error (${res.status})`);
    if (res.status === 401 || res.status === 403) pause(5 * 60_000, new HttpError(502, 'Flight provider authentication failed', 'PROVIDER_AUTH'));
    if (res.status === 429) {
      const seconds = Number(res.headers.get('retry-after')) || 60;
      pause(seconds * 1000, new HttpError(503, 'Flight provider is busy. Please try again shortly.', 'PROVIDER_BUSY'));
    }
    throw new HttpError(res.status >= 500 ? 502 : 400, message, code, { httpStatus: res.status });
  }
  if (json === null) throw new HttpError(502, 'The flight provider sent an unreadable response', 'PROVIDER_ERROR');
  // Responses are wrapped as {ok, data}; some operations are documented as {result}.
  const data = json?.data ?? json?.result ?? json;
  return (data?.result ?? data) as T;
}

interface SafSegment {
  flightNumber: string; departureTime: string; arrivalTime: string; durationMinutes: number; rbd?: string;
  equipment?: { name?: string }; operatingAirlineCode: string; marketingAirlineCode?: string;
  originAirportCode: string; destinationAirportCode: string;
  baggage?: Array<{ passengerTypeCode: string; amount: number; unit: string }>;
  availableSeats?: number | null;
}
export interface SafInventory {
  inventoryId: string;
  cabinClass?: string;
  isRefundable?: boolean | null;
  cancellationRules?: CancellationRule[];
  routes: Array<{ segments: SafSegment[]; fare?: { brandedFare?: string; isRefundable?: boolean | null } }>;
  price: { currency: string; total: number };
}

const AIRLINES: Record<string, string> = {
  IA: 'Iraqi Airways', TK: 'Turkish Airlines', PC: 'Pegasus', VF: 'AJet', QR: 'Qatar Airways', EK: 'Emirates', FZ: 'flydubai',
  G9: 'Air Arabia', RJ: 'Royal Jordanian', ME: 'Middle East Airlines', MS: 'EgyptAir', SV: 'Saudia', KU: 'Kuwait Airways',
  J9: 'Jazeera Airways', GF: 'Gulf Air', WY: 'Oman Air', EY: 'Etihad', IR: 'Iran Air', W5: 'Mahan Air', QB: 'Qeshm Air',
  EP: 'Iran Aseman', UD: 'UR Airlines', IF: 'Fly Baghdad',
};

export function mapInventory(o: SafInventory, p: SearchParams, pax: PaxCounts, rates: Rates = {}): FlightOffer | null {
  const route = o.routes?.[0];
  const raw = route?.segments ?? [];
  const native = Number(o.price?.total);
  const currency = String(o.price?.currency || '').toUpperCase();
  if (!o.inventoryId || !raw.length || !(native > 0)) return null;
  const price = toUsd(native, currency, rates);
  if (price === null) { console.warn(`[safarara] no USD rate for ${currency}: set it in Admin > Pricing`); return null; }

  const segments: Segment[] = raw.map((s) => {
    const code = s.marketingAirlineCode || s.operatingAirlineCode;
    const bag = s.baggage?.find((b) => b.passengerTypeCode === 'ADT') ?? s.baggage?.[0];
    return {
      from: s.originAirportCode, fromName: null, to: s.destinationAirportCode, toName: null,
      departAt: localIso(s.departureTime), arriveAt: localIso(s.arrivalTime), durationMinutes: s.durationMinutes || null,
      flightNumber: flightNo(code, s.flightNumber), airline: AIRLINES[code] ?? code ?? null, airlineCode: code ?? null,
      cabin: o.cabinClass?.toLowerCase() ?? null, fareClass: s.rbd ?? null, aircraft: s.equipment?.name ?? null,
      baggage: bag ? `${bag.amount} ${bag.unit}` : null,
    };
  });
  const seats = raw.map((s) => s.availableSeats).filter((n): n is number => typeof n === 'number');
  const seatsLeft = seats.length ? Math.min(...seats) : null;
  if (seatsLeft !== null && seatsLeft < pax.adults + pax.children) return null;

  let duration = 0;
  let known = true;
  segments.forEach((s, i) => {
    if (s.durationMinutes) duration += s.durationMinutes; else known = false;
    if (i) duration += minutesBetween(segments[i - 1].arriveAt, s.departAt);
  });

  return {
    id: `saf_${o.inventoryId}`,
    provider: 'safarara',
    providerAmount: String(o.price.total),
    providerCurrency: currency,
    airline: segments[0].airline, airlineLogo: null,
    flightNumbers: segments.map((s) => s.flightNumber).filter((v): v is string => !!v),
    from: p.from, to: p.to,
    departAt: segments[0].departAt, arriveAt: segments[segments.length - 1].arriveAt,
    durationMinutes: known ? duration : null,
    stops: segments.length - 1,
    via: segments.slice(0, -1).map((s) => s.to),
    price, currency: 'USD', segments,
    baggage: [...new Set(segments.map((s) => s.baggage).filter(Boolean))].join(' / ') || null,
    seatsLeft,
    fareName: route?.fare?.brandedFare ?? null,
    refundable: route?.fare?.isRefundable ?? o.isRefundable ?? null,
  };
}

async function search(p: SearchParams, pax: PaxCounts, rates: Rates): Promise<FlightOffer[]> {
  // These flags require city IATA codes (e.g. THR), but our airport picker sends airport codes (e.g. IKA).
  // With the flags off, any airport code works and we search the exact airports the traveler selected.
  const body = {
    tripType: 'ONE_WAY', cabinType: 'ECONOMY', departureDate: [p.date], origin: [p.from], destination: [p.to],
    adults: pax.adults, children: pax.children, infants: pax.infants,
    allOriginAirports: false, allDestinationAirports: false,
  };
  const deadline = Date.now() + SEARCH_BUDGET_MS();
  for (;;) {
    const data = await call<any>('POST', '/flights/search', body);
    const list = Array.isArray(data) ? data : data?.inventories ?? data?.flights;
    if (Array.isArray(list)) {
      return (list as SafInventory[]).map((o) => mapInventory(o, p, pax, rates)).filter((o): o is FlightOffer => !!o);
    }
    if (data?.wait === undefined) throw new HttpError(502, 'The flight provider sent an unreadable response', 'PROVIDER_ERROR');
    const wait = Math.max(200, Number(Array.isArray(data.wait) ? data.wait[0] : data.wait) || 2000);
    if (Date.now() + wait > deadline) throw new HttpError(504, 'The flight provider took too long', 'PROVIDER_UNAVAILABLE');
    await sleep(wait);
  }
}

interface SafRequest {
  id: string; status: string; pnr?: string; currency: string; totalFareAmount: string;
  flightRequestPassengers?: Array<{ ticket?: string }>;
}

const FAILED = ['PRE_BOOK_FAILED', 'BOOK_FAILED', 'EXPIRED', 'REFUND', 'PARTIAL_REFUND'];

const toState = (r: SafRequest): OrderState => ({
  status: r.status,
  outcome: r.status === 'BOOK_SUCCESS' ? 'done' : FAILED.includes(r.status) ? 'failed' : 'pending',
  pnrs: r.pnr ? [r.pnr] : [],
  etickets: (r.flightRequestPassengers ?? []).map((p) => p.ticket).filter((v): v is string => !!v),
  pdfUrls: [],
});

const getRequest = (id: string) => call<SafRequest>('GET', `/flights/requests/${encodeURIComponent(id)}`);

function translate(e: unknown): never {
  if (e instanceof HttpError) {
    if (e.code === 'FLIGHT_EXPIRED') throw gone();
    if (e.code === 'INSUFFICIENT_WALLET') throw noFunds();
  }
  throw e;
}

/** Providers want E.164. Local Iraqi numbers (07...) get +964. */
export const e164 = (phone: string): string => {
  const d = phone.replace(/[^\d+]/g, '').replace(/^00/, '+');
  return d.startsWith('+') ? d : d.startsWith('0') ? `+964${d.slice(1)}` : `+${d}`;
};

async function prepare(offer: FlightOffer, contact: Contact, travelers: Traveler[]): Promise<Prepared> {
  const types = { adult: 'ADT', child: 'CHD', infant: 'INF' } as const;
  const passengers = travelers.map((p) => {
    const iso = nationalityIso2(p.nationality);
    if (!iso) throw new HttpError(400, `${p.firstName} ${p.lastName}: choose a valid nationality`, 'BAD_NATIONALITY');
    if (iso === 'IR' && !/^\d{10}$/.test(p.nationalId ?? '')) {
      throw new HttpError(400, `${p.firstName} ${p.lastName}: Iranian travelers need their 10 digit national ID`, 'NATIONAL_ID_REQUIRED');
    }
    return {
      type: types[p.type], gender: p.title === 'MR' || p.title === 'MSTR' ? 'MALE' : 'FEMALE',
      firstNameEn: p.firstName, lastNameEn: p.lastName, birthdate: p.dob,
      passportId: p.passport, passportIssuerCountry: iso, passportExpiryDate: p.passportExpiry,
      isForeignCitizen: iso !== 'IR', ...(iso === 'IR' ? { nationalId: p.nationalId } : {}),
    };
  });
  const inventoryId = offer.id.replace(/^saf_/, '');
  // Fails fast with FLIGHT_EXPIRED before any passenger data is sent.
  await call('GET', `/flights/inventories/${encodeURIComponent(inventoryId)}`).catch(translate);
  const created = await call<{ id?: string; error?: unknown }>('POST', '/flights/requests',
    { inventoryId, passengers, contactPhoneNumber: e164(contact.phone), contactEmail: contact.email }, randomUUID()).catch(translate);
  if (!created?.id || created.error) throw new HttpError(502, 'Flight provider did not create the request', 'PROVIDER_DECLINED');

  const deadline = Date.now() + PREBOOK_BUDGET_MS();
  let req = await getRequest(created.id);
  while (req.status === 'INITIAL' && Date.now() < deadline) {
    await sleep(POLL_MS());
    req = await getRequest(created.id);
  }
  const changed = req.status === 'PRICE_CHANGED'
    || (req.status === 'PRE_BOOK' && Math.abs(Number(req.totalFareAmount) - Number(offer.providerAmount)) > 0.01);
  if (changed) throw new PriceChanged(req.totalFareAmount, String(req.currency || offer.providerCurrency).toUpperCase());
  if (req.status !== 'PRE_BOOK') throw new HttpError(502, 'The flight provider could not confirm this fare. Please search again.', 'PROVIDER_DECLINED');

  return {
    orderId: created.id,
    release: async () => undefined, // an unbooked request expires by itself after 20 minutes
    async commit() {
      const path = `/flights/requests/${encodeURIComponent(created.id!)}/book`;
      const key = `book-${created.id}`; // the same key makes a retry safe
      let state: SafRequest | null = null;
      try {
        state = await call<SafRequest>('POST', path, undefined, key).catch(async (e) => {
          if (!unknownOutcome(e)) throw e;
          await sleep(POLL_MS());
          return call<SafRequest>('POST', path, undefined, key);
        });
      } catch (e) {
        if (!unknownOutcome(e)) translate(e);
      }
      const until = Date.now() + BOOK_WAIT_MS();
      while ((!state || state.status === 'BOOKING' || state.status === 'PRE_BOOK') && Date.now() < until) {
        await sleep(POLL_MS());
        state = await getRequest(created.id!).catch(() => state);
      }
      if (!state) return { status: 'unknown', outcome: 'pending', pnrs: [], etickets: [], pdfUrls: [] };
      const result = toState(state);
      if (result.outcome === 'failed') throw new HttpError(502, 'The flight provider could not issue this ticket. Please search again.', 'PROVIDER_DECLINED');
      return result;
    },
  };
}

/** Fare rules of one offer. An empty list means the provider published none. */
export async function cancellationRules(offerId: string): Promise<CancellationRule[]> {
  try {
    const data = await call<CancellationRule[]>('GET', `/flights/inventories/${encodeURIComponent(offerId.replace(/^saf_/, ''))}/cancellations/rules`);
    return Array.isArray(data) ? data : [];
  } catch (e) {
    if (e instanceof HttpError && (e.code === 'NOT_FOUND' || e.code === 'HTTP_404')) return [];
    translate(e);
  }
}

/** Fare family upgrades of one offer; each one is bookable like a search result. */
export async function upsellOffers(offerId: string, p: SearchParams, pax: PaxCounts, rates: Rates): Promise<FlightOffer[]> {
  const data = await call<SafInventory[]>('GET', `/flights/inventories/${encodeURIComponent(offerId.replace(/^saf_/, ''))}/upselling`).catch(translate);
  return (Array.isArray(data) ? data : []).map((o) => mapInventory(o, p, pax, rates)).filter((o): o is FlightOffer => !!o);
}

export const safararaProvider: Provider = {
  name: 'safarara',
  configured: () => !!process.env.SAFARARA_API_KEY,
  supports: (p) => p.infants <= p.adults,
  search,
  prepare,
  status: async (id) => toState(await getRequest(id)),
  async wallet() {
    const w = await call<{ currency: string; cashBalance: string }>('GET', '/wallets/b2b');
    return { balance: w.cashBalance, currency: w.currency };
  },
};
