import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { extractOffers } from './extract';
import type { CapturedJson, Fly4allOffer, SearchParams } from './types';

export const BASE_URL = process.env.FLY4ALL_BASE_URL ?? 'https://fly4all.com';
const TOURSCOPE_API = process.env.FLY4ALL_API_BASE ?? 'https://api.tourscope.site/public/v1';

function resolveDebugDir(): string {
  const env = process.env.FLY4ALL_DEBUG_DIR;
  if (env) return path.resolve(env);
  // Default to <server>/debug/fly4all regardless of cwd.
  // src/scrapers/fly4all -> server/src; dist/scrapers/fly4all -> server/dist.
  const serverRoot = path.resolve(__dirname, '..', '..', '..');
  return path.join(serverRoot, 'debug', 'fly4all');
}
const DEBUG_DIR = resolveDebugDir();

export interface ScrapeOptions {
  /** Kept for CLI compatibility; browser is no longer required for the API flow. */
  headed?: boolean;
  /** Save raw API payloads to server/debug/fly4all for tuning. */
  discover?: boolean;
  /** Max time to wait for search results to complete. */
  settleMs?: number;
}

interface TourscopeSearchResponse {
  success?: boolean;
  payload?: { searchId?: string; status?: string };
  message?: string;
  code?: string;
}

interface TourscopeResultsResponse {
  success?: boolean;
  payload?: {
    searchId?: string;
    isComplete?: boolean;
    totalFlights?: number;
    flights?: TourscopeFlight[];
  };
  message?: string;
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
    segments?: Array<{ flightNumber?: string; airline?: { name?: string; code?: string } }>;
  }>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function writeDebug(tag: string, data: unknown): Promise<void> {
  try {
    await mkdir(DEBUG_DIR, { recursive: true });
    await writeFile(path.join(DEBUG_DIR, `${tag}.json`), JSON.stringify(data, null, 2));
  } catch {
    /* debug must never break the scrape */
  }
}

function deepLink(p: SearchParams): string {
  const q = new URLSearchParams({
    origin: p.from,
    destination: p.to,
    departureDate: p.date,
    adult: '1',
    child: '0',
    infant: '0',
    cabinClass: 'economy',
    tripType: 'oneWay',
  });
  // The site currently renders search on the home route; keep a stable link.
  return `${BASE_URL}/?${q.toString()}`;
}

function mapFlight(f: TourscopeFlight, p: SearchParams): Fly4allOffer | null {
  const leg = f.legs?.[0];
  if (!leg) return null;
  const from = leg.origin?.code || p.from;
  const to = leg.destination?.code || p.to;
  const price = Number(f.pricing?.totalPrice ?? f.pricing?.adult?.total);
  if (!Number.isFinite(price) || price <= 0) return null;
  const flightNumbers = (leg.segments ?? [])
    .map((s) => s.flightNumber)
    .filter((v): v is string => typeof v === 'string' && v.length > 0);
  const airline = leg.airline?.name || leg.segments?.[0]?.airline?.name || null;
  const airlineLogo = leg.airline?.logos?.circle || leg.airline?.logos?.square || leg.airline?.logos?.horizontal || null;
  const id = String(f.id || [from, to, p.date, ...flightNumbers, price].join('|'));
  return {
    id,
    airline,
    airlineLogo,
    flightNumbers,
    from,
    to,
    departAt: leg.departure || null,
    arriveAt: leg.arrival || null,
    durationMinutes: typeof leg.duration === 'number' ? leg.duration : null,
    stops: typeof leg.stops === 'number' ? leg.stops : null,
    price,
    currency: f.pricing?.currency?.code || 'USD',
    deepLink: deepLink(p),
  };
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'accept': 'application/json',
      'content-type': 'application/json',
      'origin': BASE_URL,
      'referer': `${BASE_URL}/`,
      'user-agent': 'RihlaBot/1.0 (+contact: admin; fly4all route cache)',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* keep null */ }
  if (!res.ok) {
    const msg = data?.message || data?.code || text.slice(0, 200) || `HTTP ${res.status}`;
    throw new Error(`fly4all search request failed (${res.status}): ${msg}`);
  }
  return data as T;
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'accept': 'application/json',
      'origin': BASE_URL,
      'referer': `${BASE_URL}/`,
      'user-agent': 'RihlaBot/1.0 (+contact: admin; fly4all route cache)',
    },
    signal: AbortSignal.timeout(30_000),
  });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* keep null */ }
  if (!res.ok) {
    const msg = data?.message || data?.code || text.slice(0, 200) || `HTTP ${res.status}`;
    throw new Error(`fly4all results request failed (${res.status}): ${msg}`);
  }
  return data as T;
}

/**
 * Scrape one route/date via Fly4all's public tourscope API (the same contract
 * the website uses). Polite: single request sequence, bounded polling, no
 * parallelism (callers queue via enqueue()).
 */
export async function searchFlights(_browser: unknown, params: SearchParams, opts: ScrapeOptions = {}): Promise<Fly4allOffer[]> {
  const tag = `${params.from}-${params.to}-${params.date}`;
  const started = Date.now();
  const timeoutMs = Math.max(15_000, opts.settleMs ?? 90_000);

  const create = await postJson<TourscopeSearchResponse>(`${TOURSCOPE_API}/flights/search`, {
    adults: 1,
    children: 0,
    infant: 0,
    cabin: 'Economy',
    tripType: 'oneWay',
    legs: [{ origin: params.from, destination: params.to, date: params.date }],
  });

  const searchId = create?.payload?.searchId;
  if (!searchId) {
    if (opts.discover) await writeDebug(`${tag}.create`, create);
    throw new Error(`fly4all search did not return a searchId: ${create?.message || 'unknown response'}`);
  }

  let last: TourscopeResultsResponse | null = null;
  while (Date.now() - started < timeoutMs) {
    last = await getJson<TourscopeResultsResponse>(`${TOURSCOPE_API}/flights/search/${encodeURIComponent(searchId)}/results`);
    if (last?.payload?.isComplete) break;
    await sleep(3000); // polite poll interval
  }

  if (opts.discover) await writeDebug(`${tag}.results`, { searchId, result: last });

  const flights = last?.payload?.flights ?? [];
  const offers = flights.map((f) => mapFlight(f, params)).filter((o): o is Fly4allOffer => !!o);

  // Fallback to generic extractor if shape ever changes (keeps old behavior available).
  if (!offers.length && flights.length) {
    const captured: CapturedJson[] = [{ url: `${TOURSCOPE_API}/flights/search/${searchId}/results`, status: 200, body: last as unknown }];
    const extracted = extractOffers(captured, params, deepLink(params));
    if (opts.discover) await writeDebug(`${tag}.extracted`, extracted);
    return extracted;
  }

  return offers;
}

/** Back-compat wrapper (no browser needed for the API flow). */
export async function withBrowser<T>(fn: (browser: unknown) => Promise<T>, _opts: { headed?: boolean } = {}): Promise<T> {
  return fn(null);
}

export function scrapeFlights(params: SearchParams, opts: ScrapeOptions = {}): Promise<Fly4allOffer[]> {
  return withBrowser((b) => searchFlights(b, params, opts), opts);
}
