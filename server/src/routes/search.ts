import { Router } from 'express';
import { z } from 'zod';
import { airports } from '../data/airports';
import { db } from '../store';
import { randomUUID } from 'crypto';

export const search = Router();

search.get('/meta/airports', (_req, res) => res.json(airports));

/**
 * Home page content. Flight destinations come from cached Fly4all offers
 * (markup applied at read time, no base price). Hotels have no data source yet
 * (marked "Soon" on Fly4all), so the client shows a coming-soon state.
 */
search.get('/content/home', async (_req, res) => {
  const d = new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10);
  let destinations: Array<{ code: string; cityEn: string; cityAr: string; countryEn: string; countryAr: string; from: number | null }> = [];
  try {
    const { cheapestByDestination } = await import('../scrapers/fly4all/cache.js');
    const { getFlightsMarkupPercent } = await import('../db/settings.js');
    const raw = await cheapestByDestination('BGW', d);
    const markupPct = await getFlightsMarkupPercent();
    destinations = raw.map((r: { code: string; cityEn: string; cityAr: string; countryEn: string; countryAr: string; from: number | null }) => {
      const a = airports.find((x) => x.code === r.code);
      const final = r.from == null ? null : Math.round(r.from * (1 + markupPct / 100) * 100) / 100;
      return {
        code: r.code,
        cityEn: a?.cityEn || r.code,
        cityAr: a?.cityAr || r.code,
        countryEn: a?.countryEn || '',
        countryAr: a?.countryAr || '',
        from: final, // marked-up price (never base)
      };
    });
  } catch {
    destinations = [];
  }
  res.json({ destinations, hotels: [], date: d, hotelsSoon: true });
});

/** Service pages (groups / visa / insurance / eSIM) have no data source yet. */
search.get('/services/:type', (_req, res) => {
  res.json([]);
});

search.post('/requests', (req, res) => {
  const body = z.object({
    service: z.enum(['groups', 'visa', 'insurance', 'esim', 'contact']),
    name: z.string().trim().min(2).max(80), phone: z.string().trim().min(6).max(25),
    details: z.string().trim().max(1000).default(''),
  }).parse(req.body);
  db.requests.unshift({ id: randomUUID(), ...body, createdAt: new Date().toISOString() });
  res.status(201).json({ ok: true });
});
