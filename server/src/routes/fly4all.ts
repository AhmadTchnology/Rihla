import { Router } from 'express';
import { getEntry, isFresh, listEntries, saveEntry } from '../scrapers/fly4all/cache';
import { scrapeFlights } from '../scrapers/fly4all/scraper';
import type { SearchParams } from '../scrapers/fly4all/types';

const router = Router();

const TTL_MS = Number(process.env.FLY4ALL_TTL_MINUTES ?? 60) * 60_000;
const LIVE = process.env.FLY4ALL_LIVE === 'true'; // run the browser on demand (needs Playwright on the server)
const ADMIN_KEY = process.env.FLY4ALL_ADMIN_KEY ?? '';

/** One browser search at a time, so a burst of requests can't spawn many Chromium processes. */
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

function validDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return false;
  const days = (d.getTime() - Date.now()) / 86_400_000;
  return days >= -1 && days <= 355;
}

function parse(q: Record<string, unknown>): SearchParams | string {
  const from = String(q.from ?? '').toUpperCase();
  const to = String(q.to ?? '').toUpperCase();
  const date = String(q.date ?? '');
  if (!/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) return 'from and to must be 3-letter IATA codes, e.g. BGW';
  if (from === to) return 'from and to must differ';
  if (!validDate(date)) return 'date must be YYYY-MM-DD, today or later, within 355 days';
  return { from, to, date };
}

// GET /api/fly4all/flights?from=BGW&to=IST&date=2027-01-15
router.get('/flights', async (req, res) => {
  const params = parse(req.query);
  if (typeof params === 'string') return res.status(400).json({ error: params });

  const cached = await getEntry(params);
  const wantsRefresh = req.query.refresh === '1';
  if (wantsRefresh && (!ADMIN_KEY || req.header('x-admin-key') !== ADMIN_KEY)) {
    return res.status(403).json({ error: 'refresh requires a valid x-admin-key' });
  }

  if (cached && isFresh(cached, TTL_MS) && !wantsRefresh) {
    return res.json({ source: 'fly4all', stale: false, ...cached, count: cached.offers.length });
  }

  if (LIVE) {
    try {
      const offers = await enqueue(() => scrapeFlights(params));
      await saveEntry(params, offers);
      const fresh = await getEntry(params);
      if (fresh) return res.json({ source: 'fly4all', stale: false, ...fresh, count: fresh.offers.length });
    } catch (err) {
      console.error('[fly4all] live scrape failed:', err);
      if (!cached) return res.status(502).json({ error: 'scrape_failed' });
    }
  }

  if (cached) return res.json({ source: 'fly4all', stale: true, ...cached, count: cached.offers.length });

  return res.status(404).json({
    error: 'not_cached',
    hint: 'Run `npm run scrape:fly4all -- --routes BGW-IST --in 14` or set FLY4ALL_LIVE=true.',
  });
});

// GET /api/fly4all/routes  -> what is currently cached
router.get('/routes', async (_req, res) => {
  res.json({ routes: await listEntries() });
});

export default router;
