import { createHash } from 'node:crypto';
import type { CapturedJson, Fly4allOffer, SearchParams } from './types';

/**
 * Fly4all's search results arrive as JSON from their own backend. We don't know
 * the exact shape, so this walks every captured JSON body and keeps objects that
 * look like a flight offer (a price + something travel related), then normalises
 * them. Once `--discover` shows you the real endpoint, you can replace this with
 * an exact mapper.
 */

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isDateStr = (v: unknown): v is string => typeof v === 'string' && /\d{4}-\d{2}-\d{2}/.test(v);

function* walk(node: unknown, depth = 0): Generator<Obj> {
  if (depth > 14) return;
  if (Array.isArray(node)) {
    for (const n of node) yield* walk(n, depth + 1);
  } else if (isObj(node)) {
    yield node;
    for (const v of Object.values(node)) yield* walk(v, depth + 1);
  }
}

function toNumber(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && /^\s*[\d.,]+\s*$/.test(v)) {
    const n = Number(v.replace(/,/g, ''));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

const PRICE_KEYS = /^(total(price|amount|fare)?|grandtotal|price|amount|fare|totalfare)$/i;
const TRAVEL_KEYS = /(airline|carrier|segment|leg|itinerar|flight|depart|origin|stops)/i;

function currencyOf(o: Obj): string | null {
  for (const k of ['currency', 'currencyCode', 'curr']) {
    const v = o[k];
    if (typeof v === 'string' && /^[A-Za-z]{3}$/.test(v)) return v.toUpperCase();
  }
  return null;
}

function readMoney(o: Obj): { price: number; currency: string } | null {
  for (const [k, v] of Object.entries(o)) {
    if (!PRICE_KEYS.test(k)) continue;
    const n = toNumber(v);
    if (n !== null && n > 0) return { price: n, currency: currencyOf(o) ?? 'USD' };
    if (isObj(v)) {
      for (const [k2, v2] of Object.entries(v)) {
        if (!PRICE_KEYS.test(k2)) continue;
        const n2 = toNumber(v2);
        if (n2 !== null && n2 > 0) return { price: n2, currency: currencyOf(v) ?? currencyOf(o) ?? 'USD' };
      }
    }
  }
  return null;
}

/** Collect every value (depth-first, in order) under keys matching `key` that pass `accept`. */
function collect(node: unknown, key: RegExp, accept: (v: unknown) => boolean, depth = 5, out: unknown[] = []): unknown[] {
  if (depth < 0) return out;
  if (Array.isArray(node)) {
    for (const n of node) collect(n, key, accept, depth - 1, out);
  } else if (isObj(node)) {
    for (const [k, v] of Object.entries(node)) {
      if (key.test(k) && accept(v)) out.push(v);
      else collect(v, key, accept, depth - 1, out);
    }
  }
  return out;
}

function nameOf(v: unknown): string | null {
  if (isStr(v)) return v;
  if (isObj(v)) {
    for (const k of ['name', 'airlineName', 'title', 'code']) if (isStr(v[k])) return v[k] as string;
  }
  return null;
}

function parseDuration(v: unknown): number | null {
  if (typeof v === 'number' && v > 0) return v > 1000 ? Math.round(v / 60) : Math.round(v); // seconds vs minutes guess
  if (!isStr(v)) return null;
  const iso = /^PT(?:(\d+)H)?(?:(\d+)M)?$/i.exec(v);
  if (iso) return Number(iso[1] ?? 0) * 60 + Number(iso[2] ?? 0);
  const human = /(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?/i.exec(v);
  if (human && (human[1] || human[2])) return Number(human[1] ?? 0) * 60 + Number(human[2] ?? 0);
  return null;
}

function timeOf(o: Obj, key: RegExp): string[] {
  const hits = collect(o, key, (v) => isDateStr(v) || isObj(v));
  const out: string[] = [];
  for (const h of hits) {
    if (isDateStr(h)) out.push(h);
    else if (isObj(h)) {
      const inner = collect(h, /(time|date|at)$/i, isDateStr, 2);
      if (inner.length) out.push(inner[0] as string);
    }
  }
  return out;
}

function normalise(o: Obj, params: SearchParams, deepLink: string): Fly4allOffer | null {
  const money = readMoney(o);
  if (!money) return null;
  if (!Object.keys(o).some((k) => TRAVEL_KEYS.test(k))) return null;

  const airline = nameOf(collect(o, /^(airline(name)?|carrier(name)?|marketingCarrier(name)?|validatingCarrier)$/i, (v) => isStr(v) || isObj(v))[0]);
  const logo = (collect(o, /(logo|image|icon)/i, (v) => typeof v === 'string' && /^https?:\/\//.test(v))[0] as string | undefined) ?? null;
  const flightNumbers = [
    ...new Set(collect(o, /^(flight(no|number|num)?|flightnumber)$/i, (v) => isStr(v) || typeof v === 'number').map(String)),
  ];
  const departs = timeOf(o, /depart/i);
  const arrives = timeOf(o, /arriv/i);

  let stops: number | null = null;
  const stopsVal = collect(o, /^(stops|numberOfStops|stopCount|stopsCount)$/i, (v) => typeof v === 'number')[0];
  if (typeof stopsVal === 'number') stops = stopsVal;
  else {
    const segs = collect(o, /^(segments|legs)$/i, Array.isArray)[0];
    if (Array.isArray(segs) && segs.length > 0) stops = segs.length - 1;
  }

  const durationMinutes = parseDuration(collect(o, /duration/i, (v) => typeof v === 'number' || isStr(v))[0]);

  const id = createHash('sha1')
    .update([airline, flightNumbers.join(','), departs[0], money.price, money.currency].join('|'))
    .digest('hex')
    .slice(0, 16);

  return {
    id,
    airline,
    airlineLogo: logo,
    flightNumbers,
    from: params.from,
    to: params.to,
    departAt: departs[0] ?? null,
    arriveAt: arrives[arrives.length - 1] ?? null,
    durationMinutes,
    stops,
    via: [],
    price: money.price,
    currency: money.currency,
    deepLink,
  };
}

export function extractOffers(captured: CapturedJson[], params: SearchParams, deepLink: string): Fly4allOffer[] {
  const byId = new Map<string, Fly4allOffer>();
  for (const c of captured) {
    for (const o of walk(c.body)) {
      const offer = normalise(o, params, deepLink);
      if (offer && !byId.has(offer.id)) byId.set(offer.id, offer);
    }
  }
  return [...byId.values()].sort((a, b) => a.price - b.price);
}
