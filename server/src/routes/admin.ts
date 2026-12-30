import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { z } from 'zod';
import { agencies } from '../db/agencies';
import { bookings, toClientBooking } from '../db/bookings';
import { requests } from '../db/requests';
import { getPricingSettings, setPricingSettings } from '../db/settings';
import { needPool, users } from '../db/users';
import { HttpError, limit, publicUser, requireRole } from '../lib/auth';

export const admin = Router();
admin.use(requireRole('admin'));

admin.get('/overview', async (_req, res) => {
  const [ov, list, openRequests, recent, topups, unsent] = await Promise.all([
    bookings.overview(), agencies.list(), requests.count(), bookings.list({ limit: 6 }), agencies.listTopups({ status: 'pending' }), bookings.unsentCount(),
  ]);
  res.json({
    totals: {
      bookings: ov.total, revenue: ov.revenue,
      activeAgencies: list.filter((a) => a.status === 'active').length,
      pendingAgencies: list.filter((a) => a.status === 'pending').length,
      openRequests, pendingTopups: topups.length, unsentEmails: unsent,
    },
    days: ov.days,
    recent: recent.map(toClientBooking),
    pending: list.filter((a) => a.status === 'pending'),
  });
});

// Pricing lives in Postgres (price_settings): the raise applies at read time, so a change affects every search at once.
const pct = z.coerce.number().min(-50).max(500);
admin.get('/pricing', async (_req, res) => res.json(await getPricingSettings()));
admin.put('/pricing', async (req, res) => {
  const s = z.object({ flightsAdjustPct: pct, hotelsAdjustPct: pct, usdToIqd: z.coerce.number().min(500).max(5000), fxRates: z.record(z.string().regex(/^[A-Z]{3}$/), z.coerce.number().positive()).optional() }).parse(req.body);
  res.json(await setPricingSettings({ ...s, fxRates: s.fxRates ?? (await getPricingSettings()).fxRates }));
});

admin.get('/agencies', async (_req, res) => res.json(await agencies.list()));

admin.post('/agencies', limit(20, 60_000, 'admin-agency'), async (req, res) => {
  const b = z.object({
    name: z.string().trim().min(2).max(80), licenseNo: z.string().trim().min(3).max(40), city: z.string().trim().min(2).max(40),
    phone: z.string().trim().min(6).max(25), ownerName: z.string().trim().min(2).max(80),
    ownerEmail: z.string().trim().toLowerCase().email(), discountPct: z.coerce.number().min(0).max(50).default(0),
  }).parse(req.body);
  if (await users.findByEmail(b.ownerEmail)) throw new HttpError(409, 'This email is already registered', 'EMAIL_TAKEN');
  const a = await agencies.create({ name: b.name, licenseNo: b.licenseNo, city: b.city, phone: b.phone, status: 'active', discountPct: b.discountPct });
  const temp = randomBytes(9).toString('base64url');
  try {
    await users.create({ name: b.ownerName, email: b.ownerEmail, role: 'agency', agencyId: a.id, passwordHash: await bcrypt.hash(temp, 10) });
  } catch (e) {
    await needPool().query('DELETE FROM agencies WHERE id = $1', [a.id]);
    throw e;
  }
  res.status(201).json({ agency: { ...a, bookings: 0 }, tempPassword: temp });
});

admin.patch('/agencies/:id', async (req, res) => {
  const b = z.object({ status: z.enum(['pending', 'active', 'suspended']).optional(), discountPct: z.coerce.number().min(0).max(50).optional() }).parse(req.body);
  const a = await agencies.update(String(req.params.id), b);
  if (!a) throw new HttpError(404, 'Agency not found', 'NOT_FOUND');
  res.json({ ...a, bookings: (await agencies.list()).find((x) => x.id === a.id)?.bookings ?? 0 });
});

admin.get('/agencies/:id/transactions', async (req, res) => res.json(await agencies.transactions(String(req.params.id))));

admin.post('/agencies/:id/wallet', async (req, res) => {
  const id = String(req.params.id);
  if (!(await agencies.get(id))) throw new HttpError(404, 'Agency not found', 'NOT_FOUND');
  const b = z.object({ amount: z.coerce.number().refine((n) => n !== 0 && Math.abs(n) <= 100000), note: z.string().trim().max(120).default('') }).parse(req.body);
  await agencies.moveMoney(id, b.amount, b.amount > 0 ? 'topup' : 'adjustment', b.note || 'Admin adjustment', req.auth!.user.name);
  const a = (await agencies.list()).find((x) => x.id === id)!;
  res.json(a);
});

admin.get('/topups', async (req, res) => {
  res.json(await agencies.listTopups({ status: typeof req.query.status === 'string' ? req.query.status : undefined }));
});
admin.post('/topups/:id/:action', async (req, res) => {
  const action = String(req.params.action);
  if (action !== 'approve' && action !== 'reject') throw new HttpError(404, 'Not found', 'NOT_FOUND');
  res.json(await agencies.resolveTopup(String(req.params.id), action === 'approve', req.auth!.user.name));
});

admin.get('/bookings', async (_req, res) => res.json((await bookings.list({ limit: 500 })).map(toClientBooking)));
admin.get('/requests', async (_req, res) => res.json(await requests.list()));
admin.get('/users', async (_req, res) => {
  const [list, ags] = await Promise.all([users.list(), agencies.list()]);
  const names = new Map(ags.map((a) => [a.id, a.name]));
  res.json(list.map((u) => ({ ...publicUser(u), agencyName: u.agencyId ? names.get(u.agencyId) : undefined })));
});
