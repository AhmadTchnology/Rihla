import cron from 'node-cron';
import { listWatchRoutes, saveEntry, recordSearchRun } from '../scrapers/fly4all/cache';
import { scrapeFlights } from '../scrapers/fly4all/scraper';
import type { SearchParams } from '../scrapers/fly4all/types';

const ENABLED = process.env.FLY4ALL_SCHEDULE === 'true';
const CRON = process.env.FLY4ALL_CRON || '15 3 * * *'; // daily 03:15 by default
const DELAY_MS = Math.max(3000, Number(process.env.FLY4ALL_SCHEDULE_DELAY_MS ?? 5000));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function ymd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

let running = false;

async function refreshOnce(): Promise<void> {
  if (running) {
    console.log('[fly4all] scheduler: previous run still in progress, skipping');
    return;
  }
  running = true;
  const startedAll = Date.now();
  try {
    const routes = (await listWatchRoutes()).filter((r) => r.active);
    if (!routes.length) {
      console.log('[fly4all] scheduler: no active watch routes');
      return;
    }
    const jobs: SearchParams[] = [];
    for (const r of routes) {
      for (const days of r.daysAhead) {
        const date = ymd(new Date(Date.now() + days * 86_400_000));
        jobs.push({ from: r.from, to: r.to, date });
      }
    }
    console.log(`[fly4all] scheduler: refreshing ${jobs.length} searches across ${routes.length} routes (delay ${DELAY_MS}ms)`);
    for (let i = 0; i < jobs.length; i++) {
      const p = jobs[i];
      const startedAt = new Date();
      try {
        // one search at a time (sequential) + polite delay between searches
        const offers = await scrapeFlights(p);
        await saveEntry(p, offers);
        await recordSearchRun(`${p.from}-${p.to}`, p.date, 'ok', offers.length, undefined, startedAt);
        console.log(`[fly4all] scheduler: ${p.from}-${p.to} ${p.date} -> ${offers.length} offers`);
      } catch (err: any) {
        console.error(`[fly4all] scheduler: ${p.from}-${p.to} ${p.date} failed:`, err?.message || err);
        try { await recordSearchRun(`${p.from}-${p.to}`, p.date, 'error', 0, err?.message || String(err), startedAt); } catch {}
      }
      if (i < jobs.length - 1) await sleep(DELAY_MS); // >=3s between searches
    }
    console.log(`[fly4all] scheduler: done in ${Math.round((Date.now() - startedAll) / 1000)}s`);
  } catch (err: any) {
    console.error('[fly4all] scheduler error:', err?.message || err);
  } finally {
    running = false;
  }
}

export function startFly4allScheduler(): void {
  if (!ENABLED) {
    console.log('[fly4all] scheduler disabled (set FLY4ALL_SCHEDULE=true to enable)');
    return;
  }
  if (!cron.validate(CRON)) {
    console.error(`[fly4all] invalid FLY4ALL_CRON: ${CRON}`);
    return;
  }
  cron.schedule(CRON, () => { void refreshOnce(); });
  console.log(`[fly4all] scheduler enabled: ${CRON}`);
}
