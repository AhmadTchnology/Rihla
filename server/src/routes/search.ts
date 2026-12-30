import { Router } from 'express';
import { z } from 'zod';
import { airports } from '../data/airports';
import { requests } from '../db/requests';
import { getPricingSettings } from '../db/settings';
import { limit } from '../lib/auth';
import { round2 } from '../lib/pricing';
import { esc, sendAdminNotice } from '../lib/mailer';
import { cheapestByDestination } from '../db/offers';

export const search = Router();

search.get('/meta/airports', (_req, res) => {
  res.set('Cache-Control', 'public, max-age=86400'); // about 4,000 rows that rarely change
  res.json(airports);
});

/** Public site settings the client needs to display prices (currently the USD to IQD rate). */
search.get('/meta/settings', async (_req, res) => {
  const s = await getPricingSettings();
  res.set('Cache-Control', 'public, max-age=60');
  res.json({ usdToIqd: s.usdToIqd });
});

/**
 * Home page: cheapest recent fare from Baghdad per destination (admin raise applied, never the base fare).
 * Hotels have no data source yet, so the client shows a coming-soon state.
 */
const POPULAR = ['IST', 'DXB', 'BEY', 'AMM', 'CAI', 'IKA', 'MHD', 'SYZ', 'IFN', 'DOH', 'AYT'];

search.get('/content/home', async (_req, res) => {
  const [fares, settings] = await Promise.all([
    cheapestByDestination('BGW').catch(() => new Map<string, number>()), getPricingSettings(),
  ]);
  // Fares only exist while a recent search is valid; popular destinations are listed either way.
  const destinations = [...new Set([...fares.keys(), ...POPULAR])].flatMap((code) => {
    const a = airports.find((x) => x.code === code);
    const base = fares.get(code);
    return a ? [{
      code, cityEn: a.cityEn, cityAr: a.cityAr, countryEn: a.countryEn, countryAr: a.countryAr,
      from: base == null ? null : round2(base * (1 + settings.flightsAdjustPct / 100)),
    }] : [];
  }).sort((a, b) => Number(a.from === null) - Number(b.from === null) || (a.from ?? 0) - (b.from ?? 0)).slice(0, 12);
  res.set('Cache-Control', 'public, max-age=60');
  res.json({ destinations, hotels: [], hotelsSoon: true });
});

/** Service pages (groups / visa / insurance / eSIM) have no catalogue yet; customers send a request instead. */
search.get('/services/:type', (_req, res) => res.json([]));

search.post('/requests', limit(5, 60_000, 'requests'), async (req, res) => {
  const body = z.object({
    service: z.enum(['groups', 'visa', 'insurance', 'esim', 'contact']),
    name: z.string().trim().min(2).max(80), phone: z.string().trim().min(6).max(25),
    details: z.string().trim().max(1000).default(''),
  }).parse(req.body);
  await requests.create(body);
  void sendAdminNotice(
    `[Rihla] New ${body.service} request from ${body.name}`,
    `<p><b>${esc(body.service)}</b> request</p><p>${esc(body.name)} · ${esc(body.phone)}</p><p>${esc(body.details).replace(/\n/g, '<br>')}</p>`,
  );
  res.status(201).json({ ok: true });
});
