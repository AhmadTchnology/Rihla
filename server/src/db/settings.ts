import { pool } from './users';

const DEFAULT = 0;

export async function getFlightsMarkupPercent(): Promise<number> {
  if (!pool) return DEFAULT;
  const { rows } = await pool.query<{ flights_adjust_pct: string }>(
    `INSERT INTO price_settings (id, flights_adjust_pct, hotels_adjust_pct)
     VALUES (true, 0, 0)
     ON CONFLICT (id) DO NOTHING
     RETURNING flights_adjust_pct`,
  );
  if (rows.length) return Number(rows[0].flights_adjust_pct);
  const res = await pool.query<{ flights_adjust_pct: string }>(`SELECT flights_adjust_pct FROM price_settings WHERE id = true`);
  return res.rows.length ? Number(res.rows[0].flights_adjust_pct) : DEFAULT;
}

export async function getPricingSettings(): Promise<{ flightsAdjustPct: number; hotelsAdjustPct: number }> {
  if (!pool) return { flightsAdjustPct: 0, hotelsAdjustPct: 0 };
  await pool.query(`INSERT INTO price_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING`);
  const { rows } = await pool.query<{ flights_adjust_pct: string; hotels_adjust_pct: string }>(
    `SELECT flights_adjust_pct, hotels_adjust_pct FROM price_settings WHERE id = true`,
  );
  const r = rows[0];
  return { flightsAdjustPct: Number(r?.flights_adjust_pct ?? 0), hotelsAdjustPct: Number(r?.hotels_adjust_pct ?? 0) };
}

export async function setPricingSettings(input: { flightsAdjustPct: number; hotelsAdjustPct: number }): Promise<{ flightsAdjustPct: number; hotelsAdjustPct: number }> {
  if (!pool) return input;
  const { rows } = await pool.query<{ flights_adjust_pct: string; hotels_adjust_pct: string }>(
    `INSERT INTO price_settings (id, flights_adjust_pct, hotels_adjust_pct)
     VALUES (true, $1, $2)
     ON CONFLICT (id) DO UPDATE SET flights_adjust_pct = EXCLUDED.flights_adjust_pct, hotels_adjust_pct = EXCLUDED.hotels_adjust_pct, updated_at = now()
     RETURNING flights_adjust_pct, hotels_adjust_pct`,
    [input.flightsAdjustPct, input.hotelsAdjustPct],
  );
  const r = rows[0];
  return { flightsAdjustPct: Number(r.flights_adjust_pct), hotelsAdjustPct: Number(r.hotels_adjust_pct) };
}
