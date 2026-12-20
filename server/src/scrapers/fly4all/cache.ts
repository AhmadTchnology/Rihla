import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { CacheEntry, Fly4allOffer, SearchParams } from './types';

const FILE = path.resolve(process.cwd(), process.env.FLY4ALL_CACHE_FILE ?? 'server/data/fly4all-cache.json');

type Store = Record<string, CacheEntry>;

export const cacheKey = (p: SearchParams): string => `${p.from}-${p.to}-${p.date}`;

async function load(): Promise<Store> {
  try {
    return JSON.parse(await fs.readFile(FILE, 'utf8')) as Store;
  } catch {
    return {};
  }
}

export async function getEntry(p: SearchParams): Promise<CacheEntry | null> {
  const store = await load();
  return store[cacheKey(p)] ?? null;
}

export async function listEntries(): Promise<Array<Pick<CacheEntry, 'from' | 'to' | 'date' | 'fetchedAt'> & { count: number }>> {
  const store = await load();
  return Object.values(store).map((e) => ({ from: e.from, to: e.to, date: e.date, fetchedAt: e.fetchedAt, count: e.offers.length }));
}

export function isFresh(entry: CacheEntry, ttlMs: number): boolean {
  return Date.now() - new Date(entry.fetchedAt).getTime() < ttlMs;
}

let writeChain: Promise<void> = Promise.resolve();

/** Serialised writes so concurrent scrapes can't corrupt the file. */
export function saveEntry(p: SearchParams, offers: Fly4allOffer[]): Promise<void> {
  writeChain = writeChain.then(async () => {
    const store = await load();
    store[cacheKey(p)] = { ...p, fetchedAt: new Date().toISOString(), offers };

    const today = new Date().toISOString().slice(0, 10);
    for (const [k, e] of Object.entries(store)) if (e.date < today) delete store[k]; // drop past dates

    await fs.mkdir(path.dirname(FILE), { recursive: true });
    const tmp = `${FILE}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(store, null, 2));
    await fs.rename(tmp, FILE);
  });
  return writeChain;
}
