import { Router } from 'express';
import { z } from 'zod';
import { airports } from '../data/airports';
import { db } from '../store';
import { randomUUID } from 'crypto';

export const search = Router();

search.get('/meta/airports', (_req, res) => res.json(airports));

/**
 * Home page content. Flight destinations get wired to the cached Fly4all offers
 * in routes/fly4all.ts (STEP 7); hotels have no data source yet (marked "Soon"
 * on Fly4all), so the client shows a coming-soon state.
 */
search.get('/content/home', (_req, res) => {
  const d = new Date(Date.now() + 21 * 86400000).toISOString().slice(0, 10);
  res.json({ destinations: [], hotels: [], date: d, hotelsSoon: true });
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
