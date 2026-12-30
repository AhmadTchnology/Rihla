import { needPool } from './users';
import type { FlightOffer, PaxCounts, ProviderName, SearchParams, Segment } from '../types';

/**
 * Short-lived cache of provider offers (table fly4all_offers). Only wholesale prices are stored; the admin raise
 * is applied at read time. A newer search hides older offers (listed = false) but keeps them bookable until
 * they expire, so one visitor's search never pulls a flight out from under another visitor's checkout.
 */

/** Shati offers are valid for 15 minutes; SafarAra sessions are short-lived too. */
export const OFFER_LIFETIME_MINUTES = 14;

export const paxKey = (p: PaxCounts) => `${p.adults}-${p.children}-${p.infants}`;

export interface StoredOffer extends FlightOffer {
  departDate: string;
  fetchedAt: string;
  expired: boolean;
  pax: PaxCounts;
}

interface Row {
  id: string; from_iata: string; to_iata: string; depart_date: string;
  airline: string | null; airline_logo: string | null; flight_numbers: string[];
  depart_at: string | null; arrive_at: string | null; duration_minutes: number | null;
  stops: number | null; via: string[] | null; total_price: string; currency: string; fetched_at: Date; expired: boolean;
  pax_adults: number; pax_children: number; pax_infants: number;
  provider: ProviderName; provider_amount: string; provider_currency: string;
  details: { segments?: Segment[]; baggage?: string | null; seatsLeft?: number | null; fareName?: string | null; refundable?: boolean | null };
}

const fromRow = (r: Row): StoredOffer => ({
  provider: r.provider, providerAmount: r.provider_amount, providerCurrency: r.provider_currency,
  fareName: r.details?.fareName ?? null, refundable: r.details?.refundable ?? null,
  id: r.id, airline: r.airline, airlineLogo: r.airline_logo, flightNumbers: r.flight_numbers ?? [],
  from: r.from_iata, to: r.to_iata, departAt: r.depart_at, arriveAt: r.arrive_at, durationMinutes: r.duration_minutes,
  stops: r.stops ?? 0, via: r.via ?? [], price: Number(r.total_price), currency: r.currency,
  segments: r.details?.segments ?? [], baggage: r.details?.baggage ?? null, seatsLeft: r.details?.seatsLeft ?? null,
  departDate: r.depart_date, fetchedAt: r.fetched_at.toISOString(), expired: r.expired,
  pax: { adults: r.pax_adults, children: r.pax_children, infants: r.pax_infants },
});

const COLUMNS = '*, (expires_at IS NULL OR expires_at < now()) AS expired';
const KEY = 'from_iata = $1 AND to_iata = $2 AND depart_date = $3 AND pax_adults = $4 AND pax_children = $5 AND pax_infants = $6';
const keyValues = (p: SearchParams, pax: PaxCounts) => [p.from, p.to, p.date, pax.adults, pax.children, pax.infants];

export async function listOffers(p: SearchParams, pax: PaxCounts): Promise<StoredOffer[]> {
  const { rows } = await needPool().query<Row>(
    `SELECT ${COLUMNS} FROM fly4all_offers WHERE ${KEY} AND listed ORDER BY total_price ASC`, keyValues(p, pax),
  );
  return rows.map(fromRow);
}

/** `listed: false` stores offers that can be booked but are not part of search results (fare upgrades). */
export async function saveOffers(p: SearchParams, pax: PaxCounts, offers: FlightOffer[], opts: { listed?: boolean } = {}): Promise<void> {
  const listed = opts.listed ?? true;
  const client = await needPool().connect();
  try {
    await client.query('BEGIN');
    if (listed) await client.query(`UPDATE fly4all_offers SET listed = false WHERE ${KEY}`, keyValues(p, pax));
    for (const o of offers) {
      await client.query(
        `INSERT INTO fly4all_offers
           (id, from_iata, to_iata, depart_date, airline, airline_logo, flight_numbers, depart_at, arrive_at,
            duration_minutes, stops, via, base_price, total_price, currency, deep_link, details,
            pax_adults, pax_children, pax_infants, provider, provider_amount, provider_currency, listed, fetched_at, expires_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13,$14,'',$15,$16,$17,$18,$20,$21,$22,$23, now(), now() + make_interval(mins => $19))
         ON CONFLICT (id) DO UPDATE SET
           from_iata = EXCLUDED.from_iata, to_iata = EXCLUDED.to_iata, depart_date = EXCLUDED.depart_date,
           base_price = EXCLUDED.base_price, total_price = EXCLUDED.total_price, details = EXCLUDED.details,
           provider_amount = EXCLUDED.provider_amount, provider_currency = EXCLUDED.provider_currency,
           pax_adults = EXCLUDED.pax_adults, pax_children = EXCLUDED.pax_children, pax_infants = EXCLUDED.pax_infants,
           listed = fly4all_offers.listed OR EXCLUDED.listed, fetched_at = now(), expires_at = EXCLUDED.expires_at`,
        [o.id, p.from, p.to, p.date, o.airline, o.airlineLogo, o.flightNumbers, o.departAt, o.arriveAt,
          o.durationMinutes, o.stops, o.via, o.price, o.currency,
          JSON.stringify({ segments: o.segments, baggage: o.baggage, seatsLeft: o.seatsLeft, fareName: o.fareName ?? null, refundable: o.refundable ?? null }),
          pax.adults, pax.children, pax.infants, OFFER_LIFETIME_MINUTES,
          o.provider, o.providerAmount, o.providerCurrency, listed],
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

export async function getOfferById(id: string): Promise<StoredOffer | null> {
  const { rows } = await needPool().query<Row>(`SELECT ${COLUMNS} FROM fly4all_offers WHERE id = $1`, [id]);
  return rows[0] ? fromRow(rows[0]) : null;
}

/** Record the price a provider quoted at booking time, so the customer's confirmation uses it. */
export async function setOfferPrice(id: string, usd: number, amount: string, currency: string): Promise<void> {
  await needPool().query(
    'UPDATE fly4all_offers SET total_price = $2, base_price = $2, provider_amount = $3, provider_currency = $4 WHERE id = $1',
    [id, usd, amount, currency],
  );
}

export async function recordSearchRun(
  p: SearchParams, pax: PaxCounts, status: 'ok' | 'error', offersCount: number, error: string | null, startedAt: Date,
): Promise<void> {
  await needPool().query(
    `INSERT INTO fly4all_search_runs (route, depart_date, pax, status, offers_count, error, started_at, finished_at, complete)
     VALUES ($1,$2,$3,$4,$5,$6,$7, now(), true)`,
    [`${p.from}-${p.to}`, p.date, paxKey(pax), status, offersCount, error, startedAt],
  );
}

export async function searchedWithNoResults(p: SearchParams, pax: PaxCounts, withinSeconds: number): Promise<boolean> {
  const { rows } = await needPool().query<{ offers_count: number }>(
    `SELECT offers_count FROM fly4all_search_runs
      WHERE route = $1 AND depart_date = $2 AND pax = $3 AND status = 'ok' AND finished_at > now() - make_interval(secs => $4)
      ORDER BY finished_at DESC LIMIT 1`,
    [`${p.from}-${p.to}`, p.date, paxKey(pax), withinSeconds],
  );
  return rows[0]?.offers_count === 0;
}

export async function recentRuns(limit = 30) {
  const { rows } = await needPool().query(
    `SELECT route, depart_date, pax, status, offers_count, error, started_at
       FROM fly4all_search_runs ORDER BY started_at DESC LIMIT $1`, [limit],
  );
  return rows;
}

export async function pruneOld(): Promise<void> {
  await needPool().query(`DELETE FROM fly4all_offers WHERE expires_at < now() - interval '1 day'`);
  await needPool().query(`DELETE FROM fly4all_search_runs WHERE started_at < now() - interval '30 days'`);
}

/** Cheapest still-valid one-adult fare per destination, for the home page. */
export async function cheapestByDestination(from: string): Promise<Map<string, number>> {
  const { rows } = await needPool().query<{ to_iata: string; min_price: string }>(
    `SELECT to_iata, MIN(total_price) AS min_price FROM fly4all_offers
      WHERE from_iata = $1 AND listed AND expires_at > now() AND pax_adults = 1 AND pax_children = 0 AND pax_infants = 0
      GROUP BY to_iata`,
    [from],
  );
  return new Map(rows.map((r) => [r.to_iata, Number(r.min_price)]));
}

/** Cheapest still-valid fare per date, for the ±3 day strip. */
export async function dateStripPrices(p: SearchParams, pax: PaxCounts, dates: string[]): Promise<Array<{ date: string; price: number | null }>> {
  const { rows } = await needPool().query<{ depart_date: string; min_price: string }>(
    `SELECT depart_date, MIN(total_price) AS min_price FROM fly4all_offers
      WHERE from_iata = $1 AND to_iata = $2 AND depart_date = ANY($3) AND listed AND expires_at > now()
        AND pax_adults = $4 AND pax_children = $5 AND pax_infants = $6
      GROUP BY depart_date`,
    [p.from, p.to, dates, pax.adults, pax.children, pax.infants],
  );
  const map = new Map(rows.map((r) => [r.depart_date, Number(r.min_price)]));
  return dates.map((date) => ({ date, price: map.get(date) ?? null }));
}
