/**
 * Fill the fare cache from the command line (needs DATABASE_URL).
 *   npm run scrape:fly4all -- --routes BGW-IST,BGW-DXB --in 14,30
 *   npm run scrape:fly4all -- --routes BGW-IST --date 2027-01-15 --discover
 * --discover writes the raw provider responses to FLY4ALL_DEBUG_DIR (default /tmp/fly4all).
 */
import { markNoFlights, recordSearchRun, saveEntry } from '../src/scrapers/fly4all/cache';
import { searchFlights } from '../src/scrapers/fly4all/scraper';
import { pool } from '../src/db/users';
import { runMigrations } from '../src/db/migrate';
import type { SearchParams } from '../src/scrapers/fly4all/types';

const argv = process.argv.slice(2);
const flag = (name: string): boolean => argv.includes(`--${name}`);
const value = (name: string): string | undefined => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const isoInDays = (n: number): string => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  if (!pool) throw new Error('Set DATABASE_URL first');
  await runMigrations();
  const routes = (value('routes') ?? 'BGW-IST').split(',').map((r) => r.trim().toUpperCase().split('-'));
  const dates = value('date') ? [value('date') as string] : (value('in') ?? '14,30').split(',').map((n) => isoInDays(Number(n)));
  const jobs: SearchParams[] = routes.flatMap(([from, to]) => dates.map((date) => ({ from, to, date })));
  const discover = flag('discover');
  let ok = 0;

  for (const job of jobs) {
    const startedAt = new Date();
    try {
      console.log(`Searching ${job.from} -> ${job.to} on ${job.date} ...`);
      const result = await searchFlights(job, { discover });
      if (result.offers.length) await saveEntry(job, result);
      else if (result.complete) await markNoFlights(job);
      await recordSearchRun(`${job.from}-${job.to}`, job.date, 'ok', result.offers.length, undefined, startedAt, { totalFlights: result.totalFlights, complete: result.complete });
      const cheapest = result.offers[0];
      console.log(`  ${result.offers.length} offers${result.complete ? '' : ' (INCOMPLETE)'}${result.totalFlights != null ? `, provider total ${result.totalFlights}` : ''}${cheapest ? `, cheapest ${cheapest.price} ${cheapest.currency}` : ''}`);
      ok++;
    } catch (err) {
      console.error(`  failed: ${(err as Error).message}`);
      await recordSearchRun(`${job.from}-${job.to}`, job.date, 'error', 0, (err as Error).message, startedAt).catch(() => undefined);
    }
    await sleep(3000); // be polite to their servers
  }
  await pool.end();
  if (ok === 0) process.exit(1);
}

void main();
