import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { extractOffers } from './extract';
import type { CapturedJson, Fly4allOffer, ScrapeResult, SearchParams } from './types';

export const BASE_URL = process.env.FLY4ALL_BASE_URL ?? 'https://fly4all.com';
const TOURSCOPE_API = process.env.FLY4ALL_API_BASE ?? 'https://api.tourscope.site/public/v1';
const USER_AGENT = process.env.FLY4ALL_USER_AGENT ?? 'RihlaBot/1.0 (+fare cache; contact: site admin)';
const DEBUG_DIR = path.resolve(process.env.FLY4ALL_DEBUG_DIR ?? path.join('/tmp', 'fly4all'));

export interface ScrapeOptions {
  /** Save raw API payloads to FLY4ALL_DEBUG_DIR for tuning. */
  discover?: boolean;
  /** Max time to wait for search results to complete. */
  settleMs?: number;
}

interface TourscopeSegment {
  flightNumber?: string;
  airline?: { name?: string; code?: string };
  origin?: { code?: string };
  destination?: { code?: string };
}
interface TourscopeFlight {
  id?: string;
  pricing?: {
    currency?: { code?: string; symbol?: string };
    totalPrice?: number;
    adult?: { total?: number; count?: number };
  };
  legs?: Array<{
    origin?: { code?: string; name?: string; city?: string };
    destination?: { code?: string; name?: string; city?: string };
    departure?: string;
    arrival?: string;
    duration?: number;
    stops?: number;
    airline?: { code?: string; name?: string; logos?: { circle?: string; square?: string; horizontal?: string } };
    segments?: TourscopeSegment[];
  }>;
}
interface TourscopeResults {
  payload?: {
    searchId?: string;
    isComplete?: boolean;
    totalFlights?: number;
    flights?: TourscopeFlight[];
    pagination?: { page?: number; limit?: number; total?: number; totalPages?: number };
  };
  message?: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function writeDebug(tag: string, data: unknown): Promise<void> {
  try {
    await mkdir(DEBUG_DIR, { recursive: true });
    await writeFile(path.join(DEBUG_DIR, `${tag}.json`), JSON.stringify(data, null, 2));
  } catch { /* debugging must never break a scrape */ }
}

function deepLink(p: SearchParams): string {
  const q = new URLSearchParams({ origin: p.from, destination: p.to, departureDate: p.date, adult: '1', child: '0', infant: '0', cabinClass: 'economy', tripType: 'oneWay' });
  return `${BASE_URL}/?${q.toString()}`;
}

/**
 * Deterministic id for an itinerary. It deliberately excludes the price and the provider's per-search id:
 * a re-scrape updates the same row in place (so a customer's open results and a booking in progress stay
 * valid) instead of producing a new id every time.
 */
export function offerId(p: SearchParams, o: Pick<Fly4allOffer, 'airline' | 'flightNumbers' | 'departAt' | 'arriveAt' | 'stops'>): string {
  return createHash('sha1')
    .update([p.from, p.to, p.date, o.airline ?? '', o.flightNumbers.join(','), o.departAt ?? '', o.arriveAt ?? '', o.stops ?? ''].join('|'))
    .digest('hex')
    .slice(0, 20);
}

export function mapFlight(f: TourscopeFlight, p: SearchParams): Fly4allOffer | null {
  const leg = f.legs?.[0];
  if (!leg) return null;
  const price = Number(f.pricing?.adult?.total ?? f.pricing?.totalPrice);
  if (!Number.isFinite(price) || price <= 0) return null;

  const segments = leg.segments ?? [];
  const flightNumbers = segments.map((s) => s.flightNumber).filter((v): v is string => typeof v === 'string' && v.length > 0);
  const airline = leg.airline?.name || segments[0]?.airline?.name || null;
  const via = segments.slice(0, -1).map((s) => s.destination?.code).filter((c): c is string => typeof c === 'string' && c.length === 3);
  const stops = typeof leg.stops === 'number' ? leg.stops : segments.length ? segments.length - 1 : null;

  const currency = (f.pricing?.currency?.code || 'USD').toUpperCase();
  if (currency !== 'USD') return null; // markup, wallet and display are all USD; never mix currencies silently

  const base = {
    airline,
    flightNumbers,
    departAt: leg.departure || null,
    arriveAt: leg.arrival || null,
    stops,
  };
  return {
    id: offerId(p, base),
    ...base,
    airlineLogo: leg.airline?.logos?.circle || leg.airline?.logos?.square || leg.airline?.logos?.horizontal || null,
    from: leg.origin?.code || p.from,
    to: leg.destination?.code || p.to,
    durationMinutes: typeof leg.duration === 'number' && leg.duration > 0 ? Math.round(leg.duration) : null,
    via,
    price: Math.round(price * 100) / 100,
    currency,
    deepLink: deepLink(p),
  };
}

async function request<T>(url: string, init: RequestInit, what: string): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await sleep(1000 * 2 ** attempt);
    try {
      const res = await fetch(url, {
        ...init,
        headers: { accept: 'application/json', origin: BASE_URL, referer: `${BASE_URL}/`, 'user-agent': USER_AGENT, ...(init.headers as Record<string, string>) },
        signal: AbortSignal.timeout(30_000),
      });
      const text = await res.text();
      let data: unknown = null;
      try { data = text ? JSON.parse(text) : null; } catch { /* non-JSON error page */ }
      if (res.ok) return data as T;
      const msg = (data as { message?: string; code?: string } | null)?.message || text.slice(0, 200) || `HTTP ${res.status}`;
      lastErr = new Error(`fly4all ${what} failed (${res.status}): ${msg}`);
      if (res.status < 500 && res.status !== 429) break; // client errors will not fix themselves
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(`fly4all ${what} failed`);
}

/**
 * Collapse duplicates: the provider can return the same itinerary several times at different prices.
 * We keep the cheapest, since the id identifies the itinerary, not the fare.
 */
export function cheapestPerItinerary(offers: Fly4allOffer[]): Fly4allOffer[] {
  const best = new Map<string, Fly4allOffer>();
  for (const o of offers) {
    const cur = best.get(o.id);
    if (!cur || o.price < cur.price) best.set(o.id, o);
  }
  return [...best.values()].sort((a, b) => a.price - b.price);
}

/**
 * Scrape one route/date via Fly4all's public tourscope API (the same contract the website uses).
 * Polite: one request sequence, bounded polling, no parallelism (callers queue searches).
 */
export async function searchFlights(params: SearchParams, opts: ScrapeOptions = {}): Promise<ScrapeResult> {
  const tag = `${params.from}-${params.to}-${params.date}`;
  const started = Date.now();
  // Max time to wait for the provider to finish a search (it normally completes in 5-30 s).
  const timeoutMs = Math.max(3_000, opts.settleMs ?? Number(process.env.FLY4ALL_SETTLE_MS ?? 75_000));

  const create = await request<{ payload?: { searchId?: string }; message?: string }>(
    `${TOURSCOPE_API}/flights/search`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        adults: 1, children: 0, infant: 0, cabin: 'Economy', tripType: 'oneWay',
        legs: [{ origin: params.from, destination: params.to, date: params.date }],
      }),
    },
    'search request',
  );
  const searchId = create?.payload?.searchId;
  if (!searchId) {
    if (opts.discover) await writeDebug(`${tag}.create`, create);
    throw new Error(`fly4all search did not return a searchId: ${create?.message || 'unknown response'}`);
  }

  const resultsUrl = `${TOURSCOPE_API}/flights/search/${encodeURIComponent(searchId)}/results`;
  let last: TourscopeResults | null = null;
  while (Date.now() - started < timeoutMs) {
    last = await request<TourscopeResults>(resultsUrl, { method: 'GET' }, 'results request');
    if (last?.payload?.isComplete) break;
    await sleep(3000);
  }
  if (opts.discover) await writeDebug(`${tag}.results`, { searchId, result: last });

  const firstFlights = last?.payload?.flights ?? [];
  let complete = !!last?.payload?.isComplete;
  const reportedTotal = last?.payload?.pagination?.total ?? last?.payload?.totalFlights ?? null;
  let flights = firstFlights;

  // The API paginates results (default limit 20). Fetch the rest politely, one request
  // at a time with a 3s gap, so we price every itinerary instead of only page 1.
  if (reportedTotal !== null && reportedTotal > firstFlights.length) {
    const byId = new Map<string, TourscopeFlight>();
    for (const f of firstFlights) if (f.id) byId.set(f.id, f);
    const pageSize = Math.min(Math.max(reportedTotal, 100), 200);
    const pagination = last?.payload?.pagination;
    const fetchPage = async (page: number, limit: number): Promise<void> => {
      const url = `${resultsUrl}?page=${page}&limit=${limit}`;
      await sleep(3000); // polite: never hit the provider concurrently
      try {
        const paged = await request<TourscopeResults>(url, { method: 'GET' }, 'results page');
        if (opts.discover) await writeDebug(`${tag}.page-${page}`, paged);
        for (const f of paged?.payload?.flights ?? []) if (f.id) byId.set(f.id, f);
      } catch (e) {
        console.warn(`[fly4all] ${tag}: page ${page} failed:`, e instanceof Error ? e.message : e);
      }
    };

    await fetchPage(1, pageSize);
    // If the provider caps limit, walk the pages it advertised until we have them all.
    const totalPages = Math.min(pagination?.totalPages ?? 1, 20);
    for (let page = 2; page <= totalPages && byId.size < reportedTotal; page++) {
      await fetchPage(page, pagination?.limit ?? 20);
    }
    flights = [...byId.values()];
    complete = complete && flights.length >= reportedTotal;
  }

  const totalFlights = reportedTotal ?? (firstFlights.length || null);
  let offers = flights.map((f) => mapFlight(f, params)).filter((o): o is Fly4allOffer => !!o);

  if (!offers.length && flights.length) {
    // The response shape changed. Fall back to the generic extractor so searches keep working.
    const captured: CapturedJson[] = [{ url: resultsUrl, status: 200, body: last }];
    offers = extractOffers(captured, params, deepLink(params)).map((o) => ({ ...o, id: offerId(params, o) }));
    if (opts.discover) await writeDebug(`${tag}.extracted`, offers);
  }
  if (totalFlights !== null && totalFlights > flights.length) {
    console.warn(`[fly4all] ${tag}: provider reports ${totalFlights} flights but returned ${flights.length} (possible pagination)`);
  }
  return { offers: cheapestPerItinerary(offers), complete, totalFlights };
}

export const scrapeFlights = searchFlights;
