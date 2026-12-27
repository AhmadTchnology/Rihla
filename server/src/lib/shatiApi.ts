import { HttpError } from './errors';
import { round2, type PaxCounts } from './fly4allPricing';
import type { Fly4allOffer, SearchParams } from '../scrapers/fly4all/types';

/**
 * Shati Flight API client (https://docs.shati.net/).
 * Used when FLIGHT_PROVIDER=api. The Fly4all scraper in src/scrapers/fly4all is left untouched.
 * Offers are mapped into the same Fly4allOffer/CacheEntry shapes so search, date strip, home cards
 * and booking storage continue to work against the rihla-api database.
 */

const BASE = () => (process.env.SHATI_API_BASE_URL || 'https://sandbox.shati.net/api').replace(/\/+$/, '');
const KEY = () => process.env.SHATI_API_KEY || '';

interface ShatiEnvelope<T> {
  trace_id?: string;
  code: string;
  message: string;
  data: T;
  meta?: Record<string, unknown> | unknown[];
}

function fail(status: number, data: any): never {
  const code = data?.code ? String(data.code) : `HTTP_${status}`;
  const meta = data?.meta && typeof data.meta === 'object' ? data.meta : undefined;
  const message = data?.message || `Shati API error (${status})`;
  if (status === 401 || status === 403) throw new HttpError(502, 'Flight provider authentication failed', 'PROVIDER_AUTH');
  if (status === 429) throw new HttpError(503, 'Flight provider is busy. Please try again shortly.', 'PROVIDER_BUSY');
  if (status >= 500) throw new HttpError(502, message, code, meta);
  if (status === 422) throw new HttpError(400, message, code, { fields: data?.data });
  throw new HttpError(400, message, code, meta);
}

async function shati<T>(path: string, init: RequestInit = {}): Promise<T> {
  const key = KEY();
  if (!key) throw new HttpError(503, 'Shati API key is not configured (set SHATI_API_KEY)', 'PROVIDER_NOT_CONFIGURED');
  const url = `${BASE()}${path.startsWith('/') ? path : `/${path}`}`;
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        authorization: `Bearer ${key}`,
        ...(init.headers as Record<string, string> || {}),
      },
      signal: init.signal ?? AbortSignal.timeout(45_000),
    });
  } catch (e) {
    throw new HttpError(502, 'Could not reach the flight provider. Please try again.', 'PROVIDER_UNAVAILABLE', { reason: e instanceof Error ? e.message : undefined });
  }
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* non-JSON response */ }
  if (!res.ok) fail(res.status, data);
  const env = data as ShatiEnvelope<T> | null;
  if (env && typeof env === 'object' && env.code && String(env.code) !== '200') fail(400, data);
  return env?.data as T;
}

export interface ShatiPriceBreakdown {
  adult_fare?: string; adult_tax?: string; adult_total?: string;
  child_fare?: string; child_tax?: string; child_total?: string;
  infant_fare?: string; infant_tax?: string; infant_total?: string;
  total_fare?: string; total_tax?: string; total?: string;
  currency_code?: string;
}

export interface ShatiOffer {
  offer_id: string;
  display_code?: string;
  prices: ShatiPriceBreakdown;
  directions: Array<{
    type: 'outbound' | 'inbound';
    is_charter?: boolean;
    segments: Array<{
      departure_date_time: string;
      arrival_date_time: string;
      cabin_type?: string;
      class?: string;
      aircraft_type?: string;
      airline?: { name?: string; iata_code?: string; icao_code?: string | null; logo?: string | null };
      origin_airport?: { name?: string; iata_code?: string; city?: { name?: string; iata_code?: string; country_iso2?: string } };
      destination_airport?: { name?: string; iata_code?: string; city?: { name?: string; iata_code?: string; country_iso2?: string } };
      flight_duration?: number;
      flight_number?: string;
      remaining_seats?: number;
      baggage?: string;
    }>;
  }>;
}

/** Normalize Search "2027-02-15T16:45:00" and Info/Reserve "2027-02-15 17:15:00". */
const toIso = (s?: string | null) => {
  if (!s) return null;
  const m = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})(?::(\d{2}))?/);
  if (!m) return s;
  return `${m[1]}T${m[2]}:${m[3] ?? '00'}Z`;
};

const num = (s?: string) => {
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
};

/** Shati's 10 requests/minute bucket on Search requires a polite gap between calls. */
const SEARCH_GAP_MS = 6_200;
let lastSearchAt = 0;
let searchQueue: Promise<unknown> = Promise.resolve();
const searchCache = new Map<string, { at: number; offers: ShatiOffer[] }>();
const SEARCH_CACHE_MS = 45_000;
/** Full raw offers (with per-passenger price breakdown) keyed by offer_id, valid for Shati's 15-min offer window. */
const rawOfferCache = new Map<string, { at: number; offer: ShatiOffer }>();
const OFFER_VALID_MS = 12 * 60_000;

function throttled<T>(fn: () => Promise<T>): Promise<T> {
  const job = searchQueue.then(async () => {
    const gap = lastSearchAt + SEARCH_GAP_MS - Date.now();
    if (gap > 0) await new Promise((r) => setTimeout(r, gap));
    lastSearchAt = Date.now();
    return fn();
  });
  searchQueue = job.catch(() => undefined);
  return job;
}

export async function searchShatiRaw(p: SearchParams, pax: PaxCounts = { adults: 1, children: 0, infants: 0 }, force = false): Promise<ShatiOffer[]> {
  const key = `${p.from}-${p.to}-${p.date}|${pax.adults}-${pax.children}-${pax.infants}`;
  const cached = searchCache.get(key);
  if (!force && cached && Date.now() - cached.at < SEARCH_CACHE_MS) return cached.offers;
  const body = {
    trip_type: 'one_way',
    cabin_type: 'economy',
    passengers: { adult: pax.adults, child: pax.children, infant: pax.infants },
    directions: [{ origin: p.from, origin_type: 'city', destination: p.to, destination_type: 'city', date: p.date }],
  };
  const data = await throttled(() => shati<ShatiOffer[]>('/v1/client/booking/flight/search', { method: 'POST', body: JSON.stringify(body) }));
  const offers = Array.isArray(data) ? data : [];
  const at = Date.now();
  searchCache.set(key, { at, offers });
  for (const o of offers) if (o?.offer_id) rawOfferCache.set(o.offer_id, { at, offer: o });
  return offers;
}

export function mapShatiOffer(o: ShatiOffer, p: SearchParams): Fly4allOffer | null {
  const segs = o.directions?.[0]?.segments ?? [];
  if (!segs.length) return null;
  const first = segs[0];
  const last = segs[segs.length - 1];
  const airline = first.airline?.name || first.airline?.iata_code || null;
  const flightNumbers = segs.map((s) => s.flight_number).filter((v): v is string => !!v);
  const departAt = toIso(first.departure_date_time);
  const arriveAt = toIso(last.arrival_date_time);
  const stops = Math.max(0, segs.length - 1);
  const via = segs.slice(0, -1).map((s) => s.destination_airport?.iata_code).filter((v): v is string => !!v);
  // Cache always stores the ONE-adult fare so /flights, dateStrip and home cards match the scraper model.
  const price = num(o.prices?.adult_total ?? o.prices?.total);
  if (!Number.isFinite(price) || price <= 0) return null;
  return {
    id: `shati_${o.offer_id}`,
    airline,
    airlineLogo: first.airline?.logo ?? null,
    flightNumbers,
    from: first.origin_airport?.iata_code || p.from,
    to: last.destination_airport?.iata_code || p.to,
    departAt,
    arriveAt,
    durationMinutes: segs.reduce((n, s) => n + (Number(s.flight_duration) || 0), 0) || null,
    stops,
    via,
    price: Math.round(price * 100) / 100,
    currency: String(o.prices?.currency_code || 'USD').toUpperCase(),
    deepLink: '',
  };
}

export async function searchShatiFlights(p: SearchParams): Promise<Fly4allOffer[]> {
  const offers = await searchShatiRaw(p);
  const best = new Map<string, Fly4allOffer>();
  for (const o of offers) {
    const mapped = mapShatiOffer(o, p);
    if (!mapped) continue;
    // One offer per itinerary, cheapest first (provider may return duplicates).
    const key = `${mapped.airline}|${mapped.flightNumbers.join(',')}|${mapped.departAt}|${mapped.arriveAt}|${mapped.stops}`;
    const cur = best.get(key);
    if (!cur || mapped.price < cur.price) best.set(key, mapped);
  }
  return [...best.values()].sort((a, b) => a.price - b.price);
}

export function isShatiOfferId(id: string): boolean { return id.startsWith('shati_'); }
export function unwrapShatiOfferId(id: string): string { return id.startsWith('shati_') ? id.slice('shati_'.length) : id; }

const itineraryKey = (o: Fly4allOffer) =>
  [o.airline ?? '', o.flightNumbers.join(','), o.departAt ?? '', o.arriveAt ?? '', o.stops ?? 0].join('|');

/**
 * Remember the wholesale total Shati confirmed for an offer + passenger mix (from a 1020010 breakdown).
 * The sandbox generates a new random set of offers per Search, so booking must reuse the offer_id from
 * the original Search result (valid 15 minutes) and its confirmed total rather than searching again.
 */
const confirmedPrices = new Map<string, { at: number; base: number }>();
const priceKey = (offerId: string, pax: PaxCounts) => `${offerId}|${pax.adults}-${pax.children}-${pax.infants}`;

export function shatiRememberPrice(offerId: string, pax: PaxCounts, base: number): void {
  if (Number.isFinite(base) && base > 0) confirmedPrices.set(priceKey(offerId, pax), { at: Date.now(), base });
}

export function shatiKnownPrice(offerId: string, pax: PaxCounts): number | null {
  const hit = confirmedPrices.get(priceKey(offerId, pax));
  if (!hit || Date.now() - hit.at > OFFER_VALID_MS) return null;
  return hit.base;
}

/**
 * Resolve the live offer_id and wholesale total for one leg and the exact passenger mix.
 * Prefers a confirmed price, then (for groups) a fresh Search with the same passenger mix matched
 * to the target itinerary or route, and finally the cached 1-adult fare for single-adult bookings.
 */
export async function shatiLegPrice(
  p: SearchParams, pax: PaxCounts, target: Fly4allOffer,
): Promise<{ offerId: string; base: number; currency: string } | null> {
  const rawId = unwrapShatiOfferId(target.id);
  const known = shatiKnownPrice(rawId, pax);
  if (known !== null) return { offerId: rawId, base: known, currency: target.currency };

  const cached = rawOfferCache.get(rawId);
  const cachedValid = !!cached && Date.now() - cached.at < OFFER_VALID_MS;
  const adultTotal = num(cached?.offer.prices?.adult_total);
  // 1 adult: the cached 1-adult Search response already contains the exact total for this offer.
  if (pax.adults === 1 && !pax.children && !pax.infants && cachedValid && adultTotal > 0) {
    const base = round2(adultTotal);
    shatiRememberPrice(rawId, pax, base);
    return { offerId: rawId, base, currency: target.currency };
  }

  // Groups (2+ adults, children, infants): a Shati offer_id is bound to the passenger mix of the
  // Search that created it, so the leg must come from a fresh Search with the exact passenger mix.
  // Prefer an itinerary match with the target offer; fall back to the same route (from/to).
  if (pax.children > 0 || pax.infants > 0 || pax.adults > 1) {
    try {
      const fresh = await searchShatiRaw(p, pax, true);
      const targetKey = itineraryKey(target);
      let best: { offerId: string; base: number } | null = null;
      for (const o of fresh) {
        const mapped = mapShatiOffer(o, p);
        if (!mapped) continue;
        const total = num(o.prices?.total);
        if (!Number.isFinite(total) || total <= 0) continue;
        if (itineraryKey(mapped) !== targetKey && !(mapped.from === target.from && mapped.to === target.to)) continue;
        const entry = { offerId: o.offer_id, base: round2(total) };
        if (!best || entry.base < best.base) best = entry;
      }
      if (best) {
        shatiRememberPrice(best.offerId, pax, best.base);
        return { ...best, currency: target.currency };
      }
    } catch {
      // Fall through: without a matching offer for this passenger mix there is nothing to book.
    }
    return null;
  }

  // Single adult: fall back to the cached one-adult fare (or the persisted price after a restart).
  const adultFare = cachedValid && adultTotal > 0 ? adultTotal : target.price;
  if (!Number.isFinite(adultFare) || adultFare <= 0) return null;
  const base = round2(adultFare);
  shatiRememberPrice(rawId, pax, base);
  return { offerId: rawId, base, currency: target.currency };
}

const NATIONALITIES: Record<string, string> = {
  iraqi: 'IQ', iraq: 'IQ', عراقي: 'IQ', كردي: 'IQ',
  iranian: 'IR', iran: 'IR', ايراني: 'IR',
  lebanese: 'LB', lebanon: 'LB', لبناني: 'LB',
  turkish: 'TR', turkey: 'TR', تركي: 'TR',
  omani: 'OM', oman: 'OM', عماني: 'OM',
  saudi: 'SA', 'saudi arabia': 'SA', سعودي: 'SA',
  emirati: 'AE', 'united arab emirates': 'AE', uae: 'AE', اماراتي: 'AE',
  qatari: 'QA', qatar: 'QA', قطري: 'QA',
  jordanian: 'JO', jordan: 'JO', اردني: 'JO',
  egyptian: 'EG', egypt: 'EG', مصري: 'EG',
  syrian: 'SY', syria: 'SY', سوري: 'SY',
  kuwaiti: 'KW', kuwait: 'KW', كويتي: 'KW',
  bahrami: 'BH', bahraini: 'BH', bahrain: 'BH', بحريني: 'BH',
  yemeni: 'YE', yemen: 'YE', يمني: 'YE',
  pakistani: 'PK', pakistan: 'PK', باكستاني: 'PK',
  indian: 'IN', india: 'IN', هندي: 'IN',
  american: 'US', 'united states': 'US', امريكي: 'US',
  british: 'GB', uk: 'GB', بريطاني: 'GB',
  german: 'DE', germany: 'DE', الماني: 'DE',
  french: 'FR', france: 'FR', فرنسي: 'FR',
  canadian: 'CA', canada: 'CA', كندي: 'CA',
  australian: 'AU', australia: 'AU', استرالي: 'AU',
  azerbaijani: 'AZ', azerbaijan: 'AZ', اذربيجاني: 'AZ',
  armenian: 'AM', armenia: 'AM', ارمني: 'AM',
  georgian: 'GE', georgia: 'GE', جورجي: 'GE',
  malaysian: 'MY', malaysia: 'MY', ماليزي: 'MY',
  indonesian: 'ID', indonesia: 'ID', اندونيسي: 'ID',
  philippine: 'PH', filipino: 'PH', philippines: 'PH',
  chinese: 'CN', china: 'CN', صيني: 'CN',
  russian: 'RU', russia: 'RU', روسي: 'RU',
  greek: 'GR', greece: 'GR', يوناني: 'GR',
  italian: 'IT', italy: 'IT', ايطالي: 'IT',
  spanish: 'ES', spain: 'ES', اسباني: 'ES',
  swiss: 'CH', switzerland: 'CH', سويسري: 'CH',
  dutch: 'NL', netherlands: 'NL', هولندي: 'NL',
  belgian: 'BE', belgium: 'BE', بلجيكي: 'BE',
  austrian: 'AT', austria: 'AT', نمساوي: 'AT',
  swedish: 'SE', sweden: 'SE', سويدي: 'SE',
  norwegian: 'NO', norway: 'NO', نرويجي: 'NO',
  danish: 'DK', denmark: 'DK', دنماركي: 'DK',
  polish: 'PL', poland: 'PL', بولندي: 'PL',
  afghan: 'AF', afghanistan: 'AF', افغاني: 'AF',
  sudanese: 'SD', sudan: 'SD', سوداني: 'SD',
  moroccan: 'MA', morocco: 'MA', مغربي: 'MA',
  tunisian: 'TN', tunisia: 'TN', تونسي: 'TN',
  algerian: 'DZ', algeria: 'DZ', جزائري: 'DZ',
  libyan: 'LY', libya: 'LY', ليبي: 'LY',
  palestinian: 'PS', palestine: 'PS', فلسطيني: 'PS',
  cypriot: 'CY', cyprus: 'CY', قبرصي: 'CY',
  maltese: 'MT', malta: 'MT', مالطي: 'MT',
  croatian: 'HR', croatia: 'HR', كرواتي: 'HR',
  serbian: 'RS', serbia: 'RS', صربي: 'RS',
  bulgarian: 'BG', bulgaria: 'BG', بلغاري: 'BG',
  romanian: 'RO', romania: 'RO', روماني: 'RO',
  hungarian: 'HU', hungary: 'HU', مجري: 'HU',
  czech: 'CZ', 'czech republic': 'CZ', تشيكي: 'CZ',
  ukrainian: 'UA', ukraine: 'UA', اوكراني: 'UA',
  turkmen: 'TM', turkmenistan: 'TM', تركماني: 'TM',
  uzbek: 'UZ', uzbekistan: 'UZ', اوزبكي: 'UZ',
  kazakh: 'KZ', kazakhstan: 'KZ', كازاخي: 'KZ',
  kyrgyz: 'KG', kyrgyzstan: 'KG', قرغيزي: 'KG',
  tajik: 'TJ', tajikistan: 'TJ', طاجيكي: 'TJ',
};

/** Shati expects ISO2 country codes; the checkout collects free-text nationalities. */
export function nationalityIso2(value: string): string {
  const raw = (value || '').trim().toLowerCase();
  if (/^[a-z]{2}$/.test(raw)) return raw.toUpperCase();
  return NATIONALITIES[raw] ?? 'IQ';
}

export interface ShatiOrder {
  id: string;
  order_number?: number | string;
  status: string;
  total_price?: string;
  total_fare?: string;
  total_tax?: string;
  currency_code?: string;
  prices?: ShatiPriceBreakdown;
  pdf_url?: string;
  directions?: Array<{ pnr?: string | null; tickets?: Array<{ e_ticket_number?: string | null; status?: string }> }>;
}

export async function shatiPreReserve(offerId: string, totalPrice: number, currencyCode = 'USD'): Promise<ShatiOrder> {
  return shati<ShatiOrder>('/v1/client/booking/flight/pre-reserve', {
    method: 'POST',
    body: JSON.stringify({ offer_id: unwrapShatiOfferId(offerId), total_price: Number(totalPrice).toFixed(2), currency_code: currencyCode }),
  });
}

export type ShatiPassenger = {
  type: 'adult' | 'child' | 'infant';
  title: string;
  firstName: string;
  lastName: string;
  dob: string;
  passport: string;
  passportExpiry: string;
  nationality: string;
};

export async function shatiReserve(input: {
  orderId: string; totalPrice: number; currencyCode?: string;
  contact: { name: string; email: string; phone: string; country?: string };
  passengers: ShatiPassenger[];
}): Promise<ShatiOrder> {
  const body = {
    order_id: input.orderId,
    contact_info: {
      full_name: input.contact.name,
      country_iso2: (input.contact.country || 'IQ').toUpperCase(),
      mobile: input.contact.phone,
      email: input.contact.email,
    },
    passengers: input.passengers.map((p) => {
      const iso = nationalityIso2(p.nationality);
      return {
        type: p.type,
        first_name: p.firstName,
        last_name: p.lastName,
        gender: (p.title === 'MR' || p.title === 'MSTR') ? 'male' : 'female',
        birthday: p.dob,
        nationality: iso,
        passport_number: p.passport,
        passport_expire_date: p.passportExpiry,
        passport_issue_country: iso,
      };
    }),
    total_price: Number(input.totalPrice).toFixed(2),
    currency_code: input.currencyCode || 'USD',
  };
  return shati<ShatiOrder>('/v1/client/booking/flight/reserve', { method: 'POST', body: JSON.stringify(body) });
}

export async function shatiOrderInfo(orderId: string): Promise<ShatiOrder> {
  return shati<ShatiOrder>(`/v1/client/booking/flight/orders/${encodeURIComponent(orderId)}`, { method: 'GET' });
}

export async function shatiExpireOrder(orderId: string): Promise<void> {
  await shati(`/v1/client/booking/flight/orders/${encodeURIComponent(orderId)}/expire`, { method: 'POST', body: '{}' });
}

export async function shatiWalletBalance(): Promise<{ currency_code: string; balance: string; locked_balance: string; credit: string }> {
  return shati('/v1/client/finance/wallets/balance', { method: 'GET' });
}
