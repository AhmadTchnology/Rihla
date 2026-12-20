import { chromium, type Browser, type Locator, type Page } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { extractOffers } from './extract';
import type { CapturedJson, Fly4allOffer, SearchParams } from './types';

export const BASE_URL = process.env.FLY4ALL_BASE_URL ?? 'https://fly4all.com';
const DEBUG_DIR = path.resolve(process.cwd(), process.env.FLY4ALL_DEBUG_DIR ?? 'server/debug/fly4all');

export interface ScrapeOptions {
  /** Show the browser window (use while tuning selectors). */
  headed?: boolean;
  /** Log every XHR/fetch call + screenshot + HTML so you can find the real search endpoint. */
  discover?: boolean;
  /** Extra wait after the search for late responses. */
  settleMs?: number;
}

/**
 * The part most likely to need tuning. Each list is tried in order; the first
 * visible match wins. Run with --headed --discover and adjust to the real DOM.
 */
export const SELECTORS = {
  from: ['[data-testid*="from" i]', 'input[placeholder*="from" i]', '[aria-label*="from" i]', 'text="From"'],
  to: ['[data-testid*="to" i]', 'input[placeholder*="to" i]', '[aria-label*="to" i]', 'text="To"'],
  departure: ['[data-testid*="depart" i]', 'input[placeholder*="depart" i]', '[aria-label*="depart" i]', 'text="Departure"'],
};

async function firstVisible(page: Page, candidates: string[], perCandidateMs = 1500): Promise<Locator> {
  for (const c of candidates) {
    const loc = page.locator(c).first();
    try {
      await loc.waitFor({ state: 'visible', timeout: perCandidateMs });
      return loc;
    } catch {
      /* try next */
    }
  }
  throw new Error(`No selector matched: ${candidates.join('  |  ')}`);
}

async function clickIfVisible(loc: Locator): Promise<boolean> {
  if (await loc.isVisible().catch(() => false)) {
    await loc.click().catch(() => undefined);
    return true;
  }
  return false;
}

async function dismissBanners(page: Page): Promise<void> {
  await clickIfVisible(page.getByRole('button', { name: /^(accept( all)?|agree|got it|ok|allow all)$/i }).first());
}

async function openFlightsTab(page: Page): Promise<void> {
  const tab = page.getByRole('tab', { name: /^flights$/i }).first();
  if (!(await clickIfVisible(tab))) await clickIfVisible(page.getByRole('button', { name: /^flights$/i }).first());
}

async function setOneWay(page: Page): Promise<void> {
  await clickIfVisible(page.getByText(/^one way$/i).first());
}

async function pickAirport(page: Page, which: 'from' | 'to', code: string): Promise<void> {
  const trigger = await firstVisible(page, SELECTORS[which]);
  await trigger.click();
  await page.keyboard.type(code, { delay: 90 }); // works whether the field is an input or opens a popover
  const re = new RegExp(`\\b${code}\\b`, 'i');
  const option = page.getByRole('option').filter({ hasText: re }).first();
  try {
    await option.waitFor({ state: 'visible', timeout: 6000 });
    await option.click();
  } catch {
    const fallback = page.locator('[role="listbox"] *, ul li, [class*="option" i]').filter({ hasText: re }).first();
    await fallback.click({ timeout: 4000 });
  }
}

async function pickDate(page: Page, iso: string): Promise<void> {
  const [y, m, d] = iso.split('-').map(Number);
  const monthName = new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });

  const trigger = await firstVisible(page, SELECTORS.departure);
  await trigger.click();

  const heading = page.getByText(new RegExp(`${monthName}\\s+${y}`, 'i')).first();
  for (let i = 0; i < 14; i++) {
    if (await heading.isVisible().catch(() => false)) break;
    await page.getByRole('button', { name: /next/i }).first().click();
    await page.waitForTimeout(250);
  }

  const byAttr = page.locator(`[data-day="${iso}"], [data-date="${iso}"], [aria-label*="${monthName} ${d}," i], [aria-label*="${monthName} ${d}th" i], [aria-label*="${monthName} ${d}st" i], [aria-label*="${monthName} ${d}nd" i], [aria-label*="${monthName} ${d}rd" i]`).first();
  if (await byAttr.isVisible().catch(() => false)) await byAttr.click();
  else await page.getByRole('gridcell', { name: String(d), exact: true }).first().click({ timeout: 4000 });

  await clickIfVisible(page.getByRole('button', { name: /^(done|apply|confirm|ok)$/i }).first());
}

interface NetworkLog {
  method: string;
  url: string;
  status: number;
  contentType: string;
  postData: string | null;
  bodyPreview: string | null;
}

async function writeDebug(page: Page, tag: string, network: NetworkLog[], captured: CapturedJson[]): Promise<void> {
  try {
    await mkdir(DEBUG_DIR, { recursive: true });
    await page.screenshot({ path: path.join(DEBUG_DIR, `${tag}.png`), fullPage: true }).catch(() => undefined);
    await writeFile(path.join(DEBUG_DIR, `${tag}.html`), await page.content().catch(() => ''));
    await writeFile(path.join(DEBUG_DIR, `${tag}.network.json`), JSON.stringify(network, null, 2));
    await writeFile(path.join(DEBUG_DIR, `${tag}.captured.json`), JSON.stringify(captured, null, 2));
  } catch {
    /* debugging must never break the scrape */
  }
}

export async function searchFlights(browser: Browser, params: SearchParams, opts: ScrapeOptions = {}): Promise<Fly4allOffer[]> {
  const context = await browser.newContext({ locale: 'en-US', viewport: { width: 1366, height: 900 } });
  const page = await context.newPage();
  const captured: CapturedJson[] = [];
  const network: NetworkLog[] = [];
  const pending: Promise<void>[] = [];
  let recording = false;
  const tag = `${params.from}-${params.to}-${params.date}`;

  page.on('response', (res) => {
    pending.push(
      (async () => {
        try {
          const req = res.request();
          const type = req.resourceType();
          if (type !== 'xhr' && type !== 'fetch') return;
          const contentType = res.headers()['content-type'] ?? '';
          const body: unknown = contentType.includes('json') ? await res.json().catch(() => null) : null;
          if (recording && body !== null && res.ok()) captured.push({ url: res.url(), status: res.status(), body });
          if (opts.discover) {
            network.push({
              method: req.method(),
              url: res.url(),
              status: res.status(),
              contentType,
              postData: req.postData()?.slice(0, 2000) ?? null,
              bodyPreview: body ? JSON.stringify(body).slice(0, 2000) : null,
            });
          }
        } catch {
          /* page closed mid-flight */
        }
      })(),
    );
  });

  try {
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => undefined);
    await dismissBanners(page);
    await openFlightsTab(page);
    await setOneWay(page);
    await pickAirport(page, 'from', params.from);
    await pickAirport(page, 'to', params.to);
    await pickDate(page, params.date);

    recording = true; // only keep responses triggered by the search itself
    await page.getByRole('button', { name: /^search$/i }).first().click();
    await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => undefined);
    await page.waitForTimeout(opts.settleMs ?? 6000);
    await Promise.allSettled(pending);

    const offers = extractOffers(captured, params, page.url());
    if (opts.discover || offers.length === 0) await writeDebug(page, tag, network, captured);
    return offers;
  } catch (err) {
    await Promise.allSettled(pending);
    await writeDebug(page, `${tag}.error`, network, captured);
    throw err;
  } finally {
    await context.close();
  }
}

export async function withBrowser<T>(fn: (browser: Browser) => Promise<T>, opts: { headed?: boolean } = {}): Promise<T> {
  const browser = await chromium.launch({ headless: !opts.headed });
  try {
    return await fn(browser);
  } finally {
    await browser.close();
  }
}

export function scrapeFlights(params: SearchParams, opts: ScrapeOptions = {}): Promise<Fly4allOffer[]> {
  return withBrowser((b) => searchFlights(b, params, opts), opts);
}
