/**
 * Usage:
 *   npx tsx server/scripts/scrape-fly4all.ts --routes BGW-IST,BGW-DXB --in 14,30
 *   npx tsx server/scripts/scrape-fly4all.ts --routes BGW-IST --date 2027-01-15 --headed --discover
 */
import { saveEntry } from '../src/scrapers/fly4all/cache';
import { searchFlights, withBrowser } from '../src/scrapers/fly4all/scraper';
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
  const routes = (value('routes') ?? 'BGW-IST').split(',').map((r) => r.trim().toUpperCase().split('-'));
  const dates = value('date') ? [value('date') as string] : (value('in') ?? '14,30').split(',').map((n) => isoInDays(Number(n)));
  const jobs: SearchParams[] = routes.flatMap(([from, to]) => dates.map((date) => ({ from, to, date })));

  const headed = flag('headed');
  const discover = flag('discover');
  let ok = 0;

  await withBrowser(async (browser) => {
    for (const job of jobs) {
      try {
        console.log(`Searching ${job.from} -> ${job.to} on ${job.date} ...`);
        const offers = await searchFlights(browser, job, { headed, discover });
        await saveEntry(job, offers);
        console.log(`  ${offers.length} offers saved${offers[0] ? ` (cheapest ${offers[0].price} ${offers[0].currency})` : ''}`);
        ok++;
      } catch (err) {
        console.error(`  failed: ${(err as Error).message}`);
      }
      await sleep(3000); // be polite to their servers
    }
  }, { headed });

  if (ok === 0) process.exit(1);
}

void main();
