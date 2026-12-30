import { needPool } from './users';

export interface PricingSettings { flightsAdjustPct: number; hotelsAdjustPct: number; usdToIqd: number; fxRates: Record<string, number> }

interface Row { flights_adjust_pct: string; hotels_adjust_pct: string; usd_to_iqd: string; fx_rates: Record<string, number> }
const map = (r: Row): PricingSettings => ({
  flightsAdjustPct: Number(r.flights_adjust_pct), hotelsAdjustPct: Number(r.hotels_adjust_pct), usdToIqd: Number(r.usd_to_iqd), fxRates: r.fx_rates ?? {},
});

// Settings change rarely but are read on every search/booking: keep a short cache.
let cached: { at: number; v: PricingSettings } | null = null;
const TTL_MS = 5_000;

export async function getPricingSettings(): Promise<PricingSettings> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.v;
  const db = needPool();
  await db.query('INSERT INTO price_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING');
  const { rows } = await db.query<Row>('SELECT flights_adjust_pct, hotels_adjust_pct, usd_to_iqd, fx_rates FROM price_settings WHERE id = true');
  const v = map(rows[0]);
  cached = { at: Date.now(), v };
  return v;
}

export async function getFlightsMarkupPercent(): Promise<number> {
  return (await getPricingSettings()).flightsAdjustPct;
}

export async function setPricingSettings(input: PricingSettings): Promise<PricingSettings> {
  const { rows } = await needPool().query<Row>(
    `INSERT INTO price_settings (id, flights_adjust_pct, hotels_adjust_pct, usd_to_iqd, fx_rates)
     VALUES (true, $1, $2, $3, $4)
     ON CONFLICT (id) DO UPDATE SET flights_adjust_pct = EXCLUDED.flights_adjust_pct,
       hotels_adjust_pct = EXCLUDED.hotels_adjust_pct, usd_to_iqd = EXCLUDED.usd_to_iqd, fx_rates = EXCLUDED.fx_rates, updated_at = now()
     RETURNING flights_adjust_pct, hotels_adjust_pct, usd_to_iqd, fx_rates`,
    [input.flightsAdjustPct, input.hotelsAdjustPct, input.usdToIqd, JSON.stringify(input.fxRates)],
  );
  cached = null; // the admin's change must apply immediately
  return map(rows[0]);
}
