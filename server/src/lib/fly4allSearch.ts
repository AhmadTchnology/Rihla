import { config } from '../config';
import { needPool } from '../db/users';
import { getEntry, getOfferById, isFresh, markNoFlights, recordSearchRun, saveEntry, type StoredOffer } from '../scrapers/fly4all/cache';
import { scrapeFlights } from '../scrapers/fly4all/scraper';
import type { CacheEntry, ScrapeResult, SearchParams } from '../scrapers/fly4all/types';
import { HttpError } from './errors';
import { searchShatiFlights } from './shatiApi';

/**
 * Orchestrates the selected flight provider: serves the Postgres cache, refreshes it in the background,
 * de-duplicates identical searches, limits concurrency and queue length, and remembers recent failures
 * so a broken provider is not hammered. Used by the API routes, the scheduler and booking re-validation.
 * Scraper mode calls scrapeFlights (Fly4all); API mode calls searchShatiFlights (Shati).
 */

export const LIVE = config.flightProvider === 'api' || process.env.FLY4ALL_LIVE === 'true';
/** Shati Search offers are valid for 15 minutes; keep the cache shorter than that. */
export const TTL_MS = config.flightProvider === 'api' ? 8 * 60_000 : Number(process.env.FLY4ALL_TTL_MINUTES ?? 60) * 60_000;
/** Stale fares may be shown (with a banner) for this long when a refresh is not possible. */
export const STALE_SERVE_MS = config.flightProvider === 'api' ? 0 : Number(process.env.FLY4ALL_STALE_SERVE_HOURS ?? 24) * 3_600_000;
/** Before booking, an offer older than this is re-checked against Fly4all (scraper mode only). */
export const REVALIDATE_AFTER_MS = Number(process.env.FLY4ALL_REVALIDATE_MINUTES ?? 15) * 60_000;
const WAIT_MS = config.flightProvider === 'api' ? 45_000 : Number(process.env.FLY4ALL_SEARCH_WAIT_MS ?? 20_000);
const CONCURRENCY = Math.max(1, Number(process.env.FLY4ALL_CONCURRENCY ?? 2));
const MAX_QUEUE = Math.max(1, Number(process.env.FLY4ALL_MAX_QUEUE ?? 8));
const FAILURE_BACKOFF_MS = 3 * 60_000;

export const keyOf = (p: SearchParams) => `${p.from}-${p.to}-${p.date}`;

// ---------- concurrency-limited job runner ----------
let active = 0;
const waiting: Array<() => void> = [];
const inflight = new Map<string, Promise<void>>();
const failures = new Map<string, { at: number; message: string }>();

async function acquire(): Promise<void> {
  if (active < CONCURRENCY) { active++; return; }
  await new Promise<void>((resolve) => waiting.push(resolve));
}
function release(): void {
  const next = waiting.shift();
  if (next) next(); else active--;
}

async function fetchFromProvider(p: SearchParams): Promise<ScrapeResult> {
  if (config.flightProvider === 'api') {
    try {
      const offers = await searchShatiFlights(p);
      return { offers, complete: true, totalFlights: offers.length, maxAgeMinutes: 12 };
    } catch (e: any) {
      // Invalid location codes (e.g. a code that is not an IATA code)
      // mean "no flights", not a search failure.
      if (e?.code === '1020022' || /invalid \(/.test(String(e?.message ?? ''))) {
        return { offers: [], complete: true, totalFlights: 0, maxAgeMinutes: 12 };
      }
      throw e;
    }
  }
  return scrapeFlights(p);
}

async function runScrape(p: SearchParams): Promise<void> {
  const startedAt = new Date();
  await acquire();
  try {
    const result = await fetchFromProvider(p);
    if (result.offers.length) {
      const { saved, removed } = await saveEntry(p, result);
      console.log(`[${config.flightProvider}] ${keyOf(p)}: ${saved} offers saved, ${removed} removed${result.complete ? '' : ' (partial result)'}`);
    } else if (result.complete) {
      await markNoFlights(p);
    }
    await recordSearchRun(`${p.from}-${p.to}`, p.date, 'ok', result.offers.length, undefined, startedAt, { totalFlights: result.totalFlights, complete: result.complete });
    failures.delete(keyOf(p));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    failures.set(keyOf(p), { at: Date.now(), message });
    console.error(`[fly4all] scrape ${keyOf(p)} failed: ${message}`);
    await recordSearchRun(`${p.from}-${p.to}`, p.date, 'error', 0, message, startedAt).catch(() => undefined);
    throw err;
  } finally {
    release();
  }
}

/**
 * Start (or join) a refresh of one route/date. `force` skips the recent-failure back-off.
 * Rejects with SEARCH_BUSY when too many searches are already waiting.
 */
export function refresh(p: SearchParams, opts: { force?: boolean; allowQueueOverflow?: boolean } = {}): Promise<void> {
  const key = keyOf(p);
  const existing = inflight.get(key);
  if (existing) return existing;

  const failed = failures.get(key);
  if (!opts.force && failed && Date.now() - failed.at < FAILURE_BACKOFF_MS) {
    return Promise.reject(new HttpError(502, 'Fares are temporarily unavailable for this search. Please try again shortly.', 'SEARCH_UNAVAILABLE'));
  }
  if (!opts.allowQueueOverflow && waiting.length >= MAX_QUEUE) {
    return Promise.reject(new HttpError(503, 'We are busy fetching fares. Please try again in a few seconds.', 'SEARCH_BUSY'));
  }
  const job = runScrape(p).finally(() => inflight.delete(key));
  inflight.set(key, job);
  job.catch(() => undefined); // callers that do not await must not trigger unhandled rejections
  return job;
}

export function isRefreshing(p: SearchParams): boolean {
  return inflight.has(keyOf(p));
}

/** True if we searched this route/date recently and the provider had no flights. */
async function searchedRecentlyWithNoResults(p: SearchParams): Promise<boolean> {
  const { rows } = await needPool().query(
    `SELECT 1 FROM fly4all_search_runs
      WHERE route = $1 AND depart_date = $2 AND status = 'ok' AND offers_count = 0 AND complete IS TRUE
        AND finished_at > now() - make_interval(mins => $3) LIMIT 1`,
    [`${p.from}-${p.to}`, p.date, Math.round(TTL_MS / 60_000)],
  );
  return rows.length > 0;
}

export type SearchStatus = 'fresh' | 'stale' | 'searching';
export interface SearchOutcome {
  status: SearchStatus;
  /** A background refresh is still running; the client should poll again. */
  refreshing: boolean;
  entry: CacheEntry | null;
}

const withTimeout = <T>(p: Promise<T>, ms: number): Promise<'timeout' | T> =>
  Promise.race([p, new Promise<'timeout'>((r) => setTimeout(() => r('timeout'), ms).unref())]);

/** Cache-first search that waits briefly for a live refresh, then degrades to stale data or "searching". */
export async function search(p: SearchParams, opts: { forceRefresh?: boolean } = {}): Promise<SearchOutcome> {
  const cached = await getEntry(p);
  const fresh = !!cached && isFresh(cached, TTL_MS);
  if (fresh && !opts.forceRefresh) return { status: 'fresh', refreshing: false, entry: cached };
  if (!cached && !opts.forceRefresh && (await searchedRecentlyWithNoResults(p))) {
    return { status: 'fresh', refreshing: false, entry: { from: p.from, to: p.to, date: p.date, fetchedAt: new Date().toISOString(), offers: [] } };
  }

  const usableStale = cached && Date.now() - new Date(cached.fetchedAt).getTime() < STALE_SERVE_MS ? cached : null;
  if (!LIVE) return { status: 'stale', refreshing: false, entry: usableStale };

  const job = refresh(p, { force: !!opts.forceRefresh });
  try {
    const done = await withTimeout(job, WAIT_MS);
    if (done !== 'timeout') return { status: 'fresh', refreshing: false, entry: await getEntry(p) ?? { from: p.from, to: p.to, date: p.date, fetchedAt: new Date().toISOString(), offers: [] } };
  } catch (e) {
    if (usableStale) return { status: 'stale', refreshing: false, entry: usableStale };
    throw e;
  }
  // Still running: show what we have (if anything) and let the client poll.
  return usableStale ? { status: 'stale', refreshing: true, entry: usableStale } : { status: 'searching', refreshing: true, entry: null };
}

/**
 * Make sure an offer's price is current before the customer is charged. Offers fetched within
 * REVALIDATE_AFTER_MS are trusted; older ones trigger a fresh search of that route/date.
 * Returns the current offer, or null when the flight is no longer offered.
 */
export async function currentOffer(id: string): Promise<StoredOffer | null> {
  const stored = await getOfferById(id);
  if (!stored) return null;
  const age = Date.now() - new Date(stored.fetchedAt).getTime();
  // API mode re-checks prices with the passenger mix via shatiLegPrice() in resolveTrip().
  if (config.flightProvider === 'api' || age < REVALIDATE_AFTER_MS) return stored;

  const p = { from: stored.from, to: stored.to, date: stored.departDate };
  if (!LIVE) {
    // Cannot re-check. Only allow booking while the stored fare is within its booking window.
    const expired = stored.expiresAt ? new Date(stored.expiresAt).getTime() < Date.now() : age > 3 * 3_600_000;
    if (expired) throw new HttpError(409, 'This fare is no longer available. Search again to see current prices.', 'OFFER_EXPIRED');
    return stored;
  }
  try {
    await withTimeout(refresh(p, { force: true, allowQueueOverflow: true }), 60_000).then((r) => {
      if (r === 'timeout') throw new HttpError(503, 'We could not verify the current fare in time. Please try again.', 'PRICE_CHECK_FAILED');
    });
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(503, 'We could not verify the current fare. Please try again in a minute.', 'PRICE_CHECK_FAILED');
  }
  return getOfferById(id); // null if the itinerary disappeared from the fresh results
}
