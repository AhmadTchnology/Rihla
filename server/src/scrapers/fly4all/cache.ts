import { pool } from '../../db/users';
import type { CacheEntry, Fly4allOffer, SearchParams } from './types';

/**
 * Postgres-backed cache (tables created by migrations/001_fly4all.sql).
 * Replaces the earlier JSON file cache; FLY4ALL_CACHE_FILE is gone.
 * Postgres stores ONLY raw Fly4all prices (base_price) - the admin raise
 * percentage is applied at read time in routes/fly4all.ts and never persisted.
 */

export const cacheKey = (p: SearchParams): string => `${p.from}-${p.to}-${p.date}`;

/** How long a booked offer stays bookable after fetch (default 24h). */
export const BOOKING_MAX_AGE_MINUTES = Number(process.env.FLY4ALL_BOOKING_MAX_AGE_MINUTES ?? 1440);

function needPool() {
  if (!pool) throw new Error('DATABASE_URL is not configured - Fly4all data requires PostgreSQL');
  return pool;
}

interface OfferRow {
  id: string; from_iata: string; to_iata: string; depart_date: string;
  airline: string | null; airline_logo: string | null; flight_numbers: string[];
  depart_at: string | null; arrive_at: string | null; duration_minutes: number | null;
  stops: number | null; base_price: string; currency: string; deep_link: string; fetched_at: Date;
}

const fromRow = (r: OfferRow): Fly4allOffer => ({
  id: r.id,
  airline: r.airline,
  airlineLogo: r.airline_logo,
  flightNumbers: r.flight_numbers ?? [],
  from: r.from_iata,
  to: r.to_iata,
  departAt: r.depart_at,
  arriveAt: r.arrive_at,
  durationMinutes: r.duration_minutes,
  stops: r.stops,
  price: Number(r.base_price),
  currency: r.currency,
  deepLink: r.deep_link,
});

const SELECT_OFFERS = `SELECT * FROM fly4all_offers WHERE from_iata = $1 AND to_iata = $2 AND depart_date = $3 ORDER BY base_price ASC`;

export async function getEntry(p: SearchParams): Promise<CacheEntry | null> {
  const { rows } = await needPool().query<OfferRow>(SELECT_OFFERS, [p.from, p.to, p.date]);
  if (!rows.length) return null;
  return {
    from: p.from, to: p.to, date: p.date,
    fetchedAt: rows[0].fetched_at.toISOString(),
    offers: rows.map(fromRow),
  };
}

export async function listEntries(): Promise<Array<Pick<CacheEntry, 'from' | 'to' | 'date' | 'fetchedAt'> & { count: number }>> {
  const { rows } = await needPool().query<{ from_iata: string; to_iata: string; depart_date: string; fetched_at: Date; count: string }>(
    `SELECT from_iata, to_iata, depart_date, MAX(fetched_at) AS fetched_at, COUNT(*) AS count
     FROM fly4all_offers GROUP BY from_iata, to_iata, depart_date ORDER BY from_iata, to_iata, depart_date`,
  );
  return rows.map((r) => ({ from: r.from_iata, to: r.to_iata, date: r.depart_date, fetchedAt: r.fetched_at.toISOString(), count: Number(r.count) }));
}

export function isFresh(entry: CacheEntry, ttlMs: number): boolean {
  return Date.now() - new Date(entry.fetchedAt).getTime() < ttlMs;
}

/** Persist a scrape result for one route/date; replaces previous offers for that route/date. */
export async function saveEntry(p: SearchParams, offers: Fly4allOffer[]): Promise<void> {
  const db = needPool();
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    for (const o of offers) {
      await client.query(
        `INSERT INTO fly4all_offers
           (id, from_iata, to_iata, depart_date, airline, airline_logo, flight_numbers,
            depart_at, arrive_at, duration_minutes, stops, base_price, currency, deep_link,
            fetched_at, expires_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14, now(), now() + make_interval(mins => $15))
         ON CONFLICT (id) DO UPDATE SET
           base_price = EXCLUDED.base_price, currency = EXCLUDED.currency,
           airline = EXCLUDED.airline, airline_logo = EXCLUDED.airline_logo,
           flight_numbers = EXCLUDED.flight_numbers, depart_at = EXCLUDED.depart_at,
           arrive_at = EXCLUDED.arrive_at, duration_minutes = EXCLUDED.duration_minutes,
           stops = EXCLUDED.stops, deep_link = EXCLUDED.deep_link,
           fetched_at = now(), expires_at = EXCLUDED.expires_at`,
        [o.id, p.from, p.to, p.date, o.airline, o.airlineLogo, o.flightNumbers,
          o.departAt, o.arriveAt, o.durationMinutes, o.stops, o.price, o.currency, o.deepLink,
          BOOKING_MAX_AGE_MINUTES],
      );
    }
    // Drop offers for this route/date that the latest scrape no longer returned.
    if (offers.length) {
      await client.query(
        `DELETE FROM fly4all_offers WHERE from_iata = $1 AND to_iata = $2 AND depart_date = $3 AND id <> ALL($4)`,
        [p.from, p.to, p.date, offers.map((o) => o.id)],
      );
    } else {
      await client.query(`DELETE FROM fly4all_offers WHERE from_iata = $1 AND to_iata = $2 AND depart_date = $3`, [p.from, p.to, p.date]);
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function recordSearchRun(route: string, departDate: string | null, status: 'ok' | 'error', offersCount: number, error?: string, startedAt?: Date): Promise<void> {
  await needPool().query(
    `INSERT INTO fly4all_search_runs (route, depart_date, status, offers_count, error, started_at, finished_at)
     VALUES ($1,$2,$3,$4,$5,$6, now())`,
    [route, departDate, status, offersCount, error ?? null, startedAt ?? new Date()],
  );
}

/** Cheapest offer per destination from `from`, for the home page. */
export async function cheapestByDestination(from: string, date: string): Promise<Array<{ code: string; cityEn: string; cityAr: string; countryEn: string; countryAr: string; from: number | null }>> {
  const { rows } = await needPool().query<{ to_iata: string; min_price: string }>(
    `SELECT to_iata, MIN(base_price) AS min_price FROM fly4all_offers
     WHERE from_iata = $1 AND depart_date = $2 GROUP BY to_iata ORDER BY min_price ASC`,
    [from, date],
  );
  return rows.map((r) => ({
    code: r.to_iata, cityEn: r.to_iata, cityAr: r.to_iata, countryEn: '', countryAr: '',
    from: Number(r.min_price),
  }));
}

/** Cheapest cached price per date - used for the ±3 day date strip. */
export async function dateStripPrices(from: string, to: string, dates: string[]): Promise<Array<{ date: string; price: number | null }>> {
  const { rows } = await needPool().query<{ depart_date: string; min_price: string }>(
    `SELECT depart_date, MIN(base_price) AS min_price FROM fly4all_offers
     WHERE from_iata = $1 AND to_iata = $2 AND depart_date = ANY($3) GROUP BY depart_date`,
    [from, to, dates],
  );
  const map = new Map(rows.map((r) => [r.depart_date, Number(r.min_price)]));
  return dates.map((d) => ({ date: d, price: map.get(d) ?? null }));
}

export interface StoredOffer extends Fly4allOffer {
  departDate: string;
  fetchedAt: string;
  expiresAt: string | null;
}

/** Offer by id for booking validation. */
export async function getOfferById(id: string): Promise<StoredOffer | null> {
  const { rows } = await needPool().query<OfferRow & { expires_at: Date | null }>(
    `SELECT * FROM fly4all_offers WHERE id = $1`, [id],
  );
  if (!rows.length) return null;
  const r = rows[0];
  return {
    ...fromRow(r),
    departDate: r.depart_date,
    fetchedAt: r.fetched_at.toISOString(),
    expiresAt: r.expires_at ? r.expires_at.toISOString() : null,
  };
}

// ---------------------------------------------
// Watch routes (scheduler refresh list)
// ---------------------------------------------

export interface WatchRoute { from: string; to: string; daysAhead: number[]; active: boolean }

export async function listWatchRoutes(): Promise<WatchRoute[]> {
  const { rows } = await needPool().query<{ from_iata: string; to_iata: string; days_ahead: number[]; active: boolean }>(
    `SELECT from_iata, to_iata, days_ahead, active FROM fly4all_watch_routes ORDER BY from_iata, to_iata`,
  );
  return rows.map((r) => ({ from: r.from_iata, to: r.to_iata, daysAhead: r.days_ahead ?? [], active: r.active }));
}

export async function upsertWatchRoute(from: string, to: string, daysAhead: number[]): Promise<WatchRoute> {
  const { rows } = await needPool().query<{ from_iata: string; to_iata: string; days_ahead: number[]; active: boolean }>(
    `INSERT INTO fly4all_watch_routes (from_iata, to_iata, days_ahead) VALUES ($1,$2,$3)
     ON CONFLICT (from_iata, to_iata) DO UPDATE SET days_ahead = EXCLUDED.days_ahead
     RETURNING *`,
    [from, to, daysAhead],
  );
  const r = rows[0];
  return { from: r.from_iata, to: r.to_iata, daysAhead: r.days_ahead ?? [], active: r.active };
}

export async function setWatchRouteActive(from: string, to: string, active: boolean): Promise<WatchRoute | null> {
  const { rows } = await needPool().query<{ from_iata: string; to_iata: string; days_ahead: number[]; active: boolean }>(
    `UPDATE fly4all_watch_routes SET active = $3 WHERE from_iata = $1 AND to_iata = $2 RETURNING *`,
    [from, to, active],
  );
  if (!rows.length) return null;
  const r = rows[0];
  return { from: r.from_iata, to: r.to_iata, daysAhead: r.days_ahead ?? [], active: r.active };
}

export async function deleteWatchRoute(from: string, to: string): Promise<boolean> {
  const res = await needPool().query(`DELETE FROM fly4all_watch_routes WHERE from_iata = $1 AND to_iata = $2`, [from, to]);
  return (res.rowCount ?? 0) > 0;
}
