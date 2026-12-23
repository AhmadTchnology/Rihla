import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { randomBytes, randomUUID } from 'crypto';
import { z } from 'zod';
import { users } from '../db/users';
import { addTx, db } from '../store';
import { HttpError, publicUser, requireRole } from '../lib/auth';
import { getPricingSettings, setPricingSettings } from '../db/settings';
import type { Agency } from '../types';

export const admin = Router();
admin.use(requireRole('admin'));

admin.get('/overview', (_req, res) => {
  const live = db.bookings.filter((b) => b.status !== 'cancelled');
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(Date.now() - (13 - i) * 86400000).toISOString().slice(0, 10);
    const day = live.filter((b) => b.createdAt.slice(0, 10) === d);
    return { date: d, bookings: day.length, revenue: Math.round(day.reduce((s, b) => s + b.total, 0)) };
  });
  const agencies = [...db.agencies.values()];
  res.json({
    totals: {
      bookings: live.length,
      revenue: Math.round(live.reduce((s, b) => s + b.total, 0)),
      activeAgencies: agencies.filter((a) => a.status === 'active').length,
      pendingAgencies: agencies.filter((a) => a.status === 'pending').length,
      openRequests: db.requests.length,
    },
    days,
    recent: db.bookings.slice(0, 6),
    pending: agencies.filter((a) => a.status === 'pending'),
  });
});

// Pricing is stored in Postgres (price_settings) so the Fly4all markup applies
// at read time and takes effect immediately without a re-scrape.
const pct = z.coerce.number().min(-50).max(500);
admin.get('/pricing', async (_req, res) => res.json(await getPricingSettings()));
admin.put('/pricing', async (req, res) => {
  const s = z.object({ flightsAdjustPct: pct, hotelsAdjustPct: pct }).parse(req.body);
  const saved = await setPricingSettings(s);
  // Keep in-memory mirror in sync for any legacy code path still reading it.
  db.settings.flightsAdjustPct = saved.flightsAdjustPct;
  db.settings.hotelsAdjustPct = saved.hotelsAdjustPct;
  res.json(saved);
});

const decorate = (a: Agency) => ({
  ...a,
  bookings: db.bookings.filter((b) => b.agencyId === a.id && b.status !== 'cancelled').length,
});

admin.get('/agencies', (_req, res) => res.json([...db.agencies.values()].map(decorate).sort((a, b) => b.createdAt.localeCompare(a.createdAt))));

admin.post('/agencies', async (req, res) => {
  const b = z.object({
    name: z.string().trim().min(2).max(80), licenseNo: z.string().trim().min(3).max(40), city: z.string().trim().min(2).max(40),
    phone: z.string().trim().min(6).max(25), ownerName: z.string().trim().min(2).max(80),
    ownerEmail: z.string().trim().toLowerCase().email(), discountPct: z.coerce.number().min(0).max(50).default(0),
  }).parse(req.body);
  if (await users.findByEmail(b.ownerEmail)) throw new HttpError(409, 'This email is already registered', 'EMAIL_TAKEN');
  const a: Agency = { id: randomUUID(), name: b.name, licenseNo: b.licenseNo, city: b.city, phone: b.phone, status: 'active', discountPct: b.discountPct, walletBalance: 0, createdAt: new Date().toISOString() };
  db.agencies.set(a.id, a);
  const temp = randomBytes(6).toString('base64url');
  await users.create({ name: b.ownerName, email: b.ownerEmail, role: 'agency', agencyId: a.id, passwordHash: await bcrypt.hash(temp, 10) });
  res.status(201).json({ agency: decorate(a), tempPassword: temp });
});

admin.patch('/agencies/:id', (req, res) => {
  const a = db.agencies.get(req.params.id);
  if (!a) throw new HttpError(404, 'Agency not found', 'NOT_FOUND');
  const b = z.object({ status: z.enum(['pending', 'active', 'suspended']).optional(), discountPct: z.coerce.number().min(0).max(50).optional() }).parse(req.body);
  if (b.status) a.status = b.status;
  if (b.discountPct !== undefined) a.discountPct = b.discountPct;
  res.json(decorate(a));
});

admin.get('/agencies/:id/transactions', (req, res) => res.json(db.txs.filter((t) => t.agencyId === req.params.id)));

admin.post('/agencies/:id/wallet', (req, res) => {
  const a = db.agencies.get(req.params.id);
  if (!a) throw new HttpError(404, 'Agency not found', 'NOT_FOUND');
  const b = z.object({ amount: z.coerce.number().refine((n) => n !== 0 && Math.abs(n) <= 100000), note: z.string().trim().max(120).default('') }).parse(req.body);
  if (a.walletBalance + b.amount < 0) throw new HttpError(400, 'Balance cannot go below zero', 'BAD_AMOUNT');
  a.walletBalance = Math.round((a.walletBalance + b.amount) * 100) / 100;
  addTx({ agencyId: a.id, type: b.amount > 0 ? 'topup' : 'adjustment', amount: b.amount, note: b.note || 'Admin adjustment', by: req.auth!.user.name });
  res.json(decorate(a));
});

admin.get('/bookings', (_req, res) => res.json(db.bookings));
admin.get('/requests', (_req, res) => res.json(db.requests));
admin.get('/users', async (_req, res) => {
  const list = await users.list();
  res.json(list.map((u) => ({ ...publicUser(u), agencyName: u.agencyId ? db.agencies.get(u.agencyId)?.name : undefined })));
});
