import { airportByCode, isIraq } from '../data/airports';
import { airlines, type Airline } from '../data/airlines';
import { rng, hash } from './rand';

export type Cabin = 'economy' | 'premium' | 'business';

export interface FlightQuery {
  from: string;
  to: string;
  date: string; // YYYY-MM-DD
  returnDate?: string;
  adults: number;
  children: number;
  infants: number;
  cabin: Cabin;
}

export interface Leg {
  from: string;
  to: string;
  flightNo: string;
  departAt: string; // local, YYYY-MM-DDTHH:mm
  arriveAt: string; // local
  durationMin: number;
  stops: number;
  via?: string;
}

export interface RawOffer {
  id: string;
  airline: Pick<Airline, 'code' | 'nameEn' | 'nameAr'>;
  outbound: Leg;
  inbound?: Leg;
  /** Total fare for one adult, all legs, USD, before pricing rules. */
  fareAdult: number;
}

const CABIN_MULT: Record<Cabin, number> = { economy: 1, premium: 1.6, business: 2.8 };

function km(a: string, b: string): number {
  const p = airportByCode.get(a)!;
  const q = airportByCode.get(b)!;
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(q.lat - p.lat);
  const dLon = toRad(q.lon - p.lon);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(p.lat)) * Math.cos(toRad(q.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

type Mode = 'direct' | 'stop' | null;

function routeMode(al: Airline, from: string, to: string): Mode {
  const fi = isIraq(from);
  const ti = isIraq(to);
  if (al.iraqi) {
    if (fi && ti) return 'direct';
    if (fi && al.direct?.includes(to)) return 'direct';
    if (ti && al.direct?.includes(from)) return 'direct';
    return null;
  }
  if (fi && ti) return null;
  if (from === al.hub || to === al.hub) return 'direct';
  return 'stop';
}

function fmt(ms: number): string {
  return new Date(ms).toISOString().slice(0, 16);
}

function makeLeg(al: Airline, mode: 'direct' | 'stop', from: string, to: string, date: string, cabin: Cabin, r: () => number) {
  const a = airportByCode.get(from)!;
  const b = airportByCode.get(to)!;
  const dist = km(from, to);
  let durationMin: number;
  let via: string | undefined;
  if (mode === 'direct') {
    durationMin = Math.round((dist / 780) * 60 + 35);
  } else {
    via = al.hub!;
    const viaDist = km(from, via) + km(via, to);
    durationMin = Math.round((viaDist / 780) * 60 + 70 + 90 + r() * 150);
  }
  const depMin = Math.floor(r() * 288) * 5;
  const base = Date.parse(`${date}T00:00:00Z`) + depMin * 60000;
  const dep = base;
  const arr = base - a.tz * 3600000 + durationMin * 60000 + b.tz * 3600000;

  const days = (Date.parse(`${date}T00:00:00Z`) - Date.now()) / 86400000;
  const demand = days < 3 ? 1.35 : days < 7 ? 1.2 : days < 14 ? 1.08 : days > 60 ? 0.95 : 1;
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  const weekend = dow === 4 || dow === 5 ? 1.06 : 1;
  let fare = (40 + dist * 0.075) * al.factor * (mode === 'direct' ? 1 : 0.9) * CABIN_MULT[cabin] * demand * weekend * (0.92 + r() * 0.16);
  if (isIraq(from) && isIraq(to)) fare = Math.max(fare, 48);
  const leg: Leg = {
    from, to,
    flightNo: `${al.code} ${100 + Math.floor(r() * 880)}`,
    departAt: fmt(dep), arriveAt: fmt(arr),
    durationMin, stops: mode === 'direct' ? 0 : 1, via,
  };
  return { leg, fare };
}

export function buildOffers(q: FlightQuery): RawOffer[] {
  const out: RawOffer[] = [];
  for (const al of airlines) {
    const m1 = routeMode(al, q.from, q.to);
    const m2 = q.returnDate ? routeMode(al, q.to, q.from) : m1;
    if (!m1 || !m2) continue;
    const variants = m1 === 'direct' ? 2 : 1;
    for (let v = 0; v < variants; v++) {
      const r = rng(`${al.code}|${q.from}|${q.to}|${q.date}|${q.returnDate ?? ''}|${q.cabin}|${v}`);
      const o = makeLeg(al, m1, q.from, q.to, q.date, q.cabin, r);
      const i = q.returnDate ? makeLeg(al, m2, q.to, q.from, q.returnDate, q.cabin, r) : undefined;
      const fare = o.fare + (i?.fare ?? 0);
      out.push({
        id: `${al.code}${(hash(`${o.leg.flightNo}${o.leg.departAt}${i?.leg.departAt ?? ''}`) % 100000).toString(36)}`,
        airline: { code: al.code, nameEn: al.nameEn, nameAr: al.nameAr },
        outbound: o.leg, inbound: i?.leg, fareAdult: Math.round(fare),
      });
    }
  }
  return out.sort((a, b) => a.fareAdult - b.fareAdult).slice(0, 12);
}

export const paxFactor = (q: Pick<FlightQuery, 'adults' | 'children' | 'infants'>) =>
  q.adults + q.children * 0.75 + q.infants * 0.1;

export function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
}
