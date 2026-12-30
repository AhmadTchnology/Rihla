import { listOffers, paxKey, recordSearchRun, saveOffers, searchedWithNoResults, type StoredOffer } from '../db/offers';
import type { PaxCounts, SearchParams } from '../types';
import { HttpError } from './errors';
import { getPricingSettings } from '../db/settings';
import { searchAll } from './providers';

/**
 * Cache-first flight search: serves recent offers from Postgres, joins identical searches, bounds the queue
 * behind the providers' rate limits and remembers recent failures.
 */

/** Short enough that a listed offer still has several minutes of its 15 minute life left for checkout. */
const TTL_MS = 5 * 60_000;
const WAIT_MS = Number(process.env.SEARCH_WAIT_MS ?? 20_000);
const MAX_PENDING = Number(process.env.SEARCH_MAX_QUEUE ?? 10);
const FAILURE_BACKOFF_MS = 30_000;

const inflight = new Map<string, Promise<void>>();
const failures = new Map<string, number>();

async function run(p: SearchParams, pax: PaxCounts, key: string): Promise<void> {
  const startedAt = new Date();
  try {
    const { offers, errors } = await searchAll(p, pax, (await getPricingSettings()).fxRates);
    await saveOffers(p, pax, offers);
    // With one provider down the result is incomplete: record it as an error so it is not treated as "no flights".
    await recordSearchRun(p, pax, errors.length ? 'error' : 'ok', offers.length, errors.join('; ') || null, startedAt);
    failures.delete(key);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    failures.set(key, Date.now());
    console.error(`[search] ${key} failed: ${message}`);
    await recordSearchRun(p, pax, 'error', 0, message, startedAt).catch(() => undefined);
    throw err;
  }
}

function refresh(p: SearchParams, pax: PaxCounts, force: boolean): Promise<void> {
  const key = `${p.from}-${p.to}-${p.date}|${paxKey(pax)}`;
  const existing = inflight.get(key);
  if (existing) return existing;
  if (!force && Date.now() - (failures.get(key) ?? 0) < FAILURE_BACKOFF_MS) {
    return Promise.reject(new HttpError(502, 'Fares are temporarily unavailable for this search. Please try again shortly.', 'SEARCH_UNAVAILABLE'));
  }
  if (inflight.size >= MAX_PENDING) {
    return Promise.reject(new HttpError(503, 'We are busy fetching fares. Please try again in a few seconds.', 'SEARCH_BUSY'));
  }
  const job = run(p, pax, key).finally(() => inflight.delete(key));
  inflight.set(key, job);
  job.catch(() => undefined); // a caller that stopped waiting must not cause an unhandled rejection
  return job;
}

export type SearchOutcome = { status: 'searching' } | { status: 'fresh'; fetchedAt: string; offers: StoredOffer[] };

export async function search(p: SearchParams, pax: PaxCounts, opts: { force?: boolean } = {}): Promise<SearchOutcome> {
  if (!opts.force) {
    const cached = await listOffers(p, pax);
    if (cached.length && Date.now() - Date.parse(cached[0].fetchedAt) < TTL_MS) {
      return { status: 'fresh', fetchedAt: cached[0].fetchedAt, offers: cached };
    }
    if (await searchedWithNoResults(p, pax, TTL_MS / 1000)) return { status: 'fresh', fetchedAt: new Date().toISOString(), offers: [] };
  }
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<'timeout'>((r) => { timer = setTimeout(() => r('timeout'), WAIT_MS); });
  const done = await Promise.race([refresh(p, pax, !!opts.force), timeout]).finally(() => clearTimeout(timer));
  if (done === 'timeout') return { status: 'searching' };
  const offers = await listOffers(p, pax);
  return { status: 'fresh', fetchedAt: offers[0]?.fetchedAt ?? new Date().toISOString(), offers };
}
