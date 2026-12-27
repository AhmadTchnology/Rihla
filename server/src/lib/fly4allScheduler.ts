import cron from 'node-cron';
import { config, databaseName } from '../config';
import { airports } from '../data/airports';
import { getEntry, isFresh, listWatchRoutes, pruneOld, seedWatchRoutes } from '../scrapers/fly4all/cache';
import { refresh } from './fly4allSearch';
import { pollShatiOrders, retryUnsentEmails } from './fly4allBookingService';
import type { SearchParams } from '../scrapers/fly4all/types';

const ENABLED = process.env.FLY4ALL_SCHEDULE === 'true';
const CRON = process.env.FLY4ALL_CRON || '15 */6 * * *'; // every 6 hours
const DELAY_MS = Math.max(3000, Number(process.env.FLY4ALL_SCHEDULE_DELAY_MS ?? 5000));
/** Skip searches whose cached fares are newer than this (restarts must not re-scrape everything). */
const MIN_AGE_MS = Number(process.env.FLY4ALL_SCHEDULE_MIN_AGE_MINUTES ?? 120) * 60_000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const ymd = (d: Date) => d.toISOString().slice(0, 10);

let running = false;

export async function refreshWatchRoutes(): Promise<void> {
  if (running) { console.log('[fly4all] scheduler: previous run still in progress, skipping'); return; }
  running = true;
  const t0 = Date.now();
  try {
    const routes = (await listWatchRoutes()).filter((r) => r.active);
    const jobs: SearchParams[] = routes.flatMap((r) => r.daysAhead.map((d) => ({ from: r.from, to: r.to, date: ymd(new Date(Date.now() + d * 86_400_000)) })));
    console.log(`[fly4all] scheduler: ${jobs.length} searches across ${routes.length} routes`);
    let ran = 0;
    for (const p of jobs) {
      const cached = await getEntry(p).catch(() => null);
      if (cached && isFresh(cached, MIN_AGE_MS)) continue;
      try {
        await refresh(p, { force: true, allowQueueOverflow: true }); // sequential + polite delay
      } catch { /* refresh() already logged and recorded the failure */ }
      ran++;
      await sleep(DELAY_MS);
    }
    const pruned = await pruneOld();
    console.log(`[fly4all] scheduler: ${ran} searches in ${Math.round((Date.now() - t0) / 1000)}s; pruned ${pruned.offers} old offers`);
  } catch (err) {
    console.error('[fly4all] scheduler error:', err instanceof Error ? err.message : err);
  } finally {
    running = false;
  }
}

const timers: Array<ReturnType<typeof setInterval> | { stop: () => void }> = [];

export async function startBackgroundJobs(): Promise<void> {
  // Booking emails: retry until the admin copy is delivered, whatever the fares scheduler is doing.
  timers.push(setInterval(() => { void retryUnsentEmails().catch((e) => console.error('[mail] retry failed:', e)); }, 60_000));

  if (config.flightProvider === 'api') {
    // Shati books are made online; poll orders until PNR/e-ticket are issued.
    timers.push(setInterval(() => { void pollShatiOrders().catch((e) => console.error('[shati] poll failed:', e)); }, 10 * 60_000));
    console.log(`[shati] API provider active on ${databaseName()}; scraper scheduler disabled`);
    return;
  }

  const seeded = await seedWatchRoutes(new Set(airports.map((a) => a.code))).catch((e) => { console.error('[fly4all] seeding failed:', e); return 0; });
  if (seeded) console.log(`[fly4all] seeded ${seeded} default watch routes`);

  if (!ENABLED) {
    console.log('[fly4all] scheduler disabled (set FLY4ALL_SCHEDULE=true to keep popular routes fresh)');
    return;
  }
  if (!cron.validate(CRON)) { console.error(`[fly4all] invalid FLY4ALL_CRON: ${CRON}`); return; }
  timers.push(cron.schedule(CRON, () => { void refreshWatchRoutes(); }));
  console.log(`[fly4all] scheduler enabled: ${CRON}`);
  // Warm an empty cache shortly after boot so the home page has fares without waiting for the first tick.
  setTimeout(() => { void refreshWatchRoutes(); }, 20_000).unref();
}

export function stopBackgroundJobs(): void {
  for (const t of timers) { if ('stop' in t) t.stop(); else clearInterval(t); }
}
