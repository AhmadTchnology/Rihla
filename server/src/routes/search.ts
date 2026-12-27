import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config';
import { airports } from '../data/airports';
import { requests } from '../db/requests';
import { getPricingSettings } from '../db/settings';
import { limit } from '../lib/auth';
import { round2 } from '../lib/fly4allPricing';
import { esc, sendAdminNotice } from '../lib/mailer';
import { cheapestByDestination } from '../scrapers/fly4all/cache';

export const search = Router();

search.get('/meta/airports', (_req, res) => {
  // Short TTL so newly supported destinations reach returning visitors promptly.
  res.set('Cache-Control', 'public, max-age=300');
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
search.get('/content/home', async (_req, res) => {
  // Shati Search offers are valid for 15 minutes, so only very recent fares are shown on the home page.
  const freshMinutes = config.flightProvider === 'api' ? 15 : 24 * 60;
  const [raw, settings] = await Promise.all([cheapestByDestination('BGW', freshMinutes).catch(() => []), getPricingSettings()]);
  const destinations = raw.map((r) => {
    const a = airports.find((x) => x.code === r.code);
    return {
      code: r.code, cityEn: a?.cityEn ?? r.code, cityAr: a?.cityAr ?? r.code,
      countryEn: a?.countryEn ?? '', countryAr: a?.countryAr ?? '',
      from: r.from == null ? null : round2(r.from * (1 + settings.flightsAdjustPct / 100)),
    };
  });
  // Keep requested regional destinations discoverable on the home page even before
  // a Baghdad fare has been cached; the cards link to normal live flight search.
  const visibleCodes = new Set(destinations.map((d) => d.code));
  for (const code of ['BEY', 'IKA', 'MHD', 'SYZ', 'IFN']) {
    const a = airports.find((x) => x.code === code);
    if (a && !visibleCodes.has(code)) {
      destinations.push({
        code: a.code, cityEn: a.cityEn, cityAr: a.cityAr,
        countryEn: a.countryEn, countryAr: a.countryAr, from: null,
      });
    }
  }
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
