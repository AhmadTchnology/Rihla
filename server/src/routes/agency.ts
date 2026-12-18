import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { z } from 'zod';
import { users } from '../db/users';
import { addTx, db } from '../store';
import { HttpError, publicUser, requireRole } from '../lib/auth';

export const agency = Router();
agency.use(requireRole('agency'));

function current(req: Express.Request) {
  const a = req.auth?.agency;
  if (!a) throw new HttpError(404, 'No agency is linked to this account', 'NOT_FOUND');
  return a;
}

agency.get('/overview', async (req, res) => {
  const a = current(req);
  const mine = db.bookings.filter((b) => b.agencyId === a.id);
  const monthStart = new Date(); monthStart.setUTCDate(1); monthStart.setUTCHours(0, 0, 0, 0);
  const month = mine.filter((b) => b.status !== 'cancelled' && new Date(b.createdAt) >= monthStart);
  res.json({
    agency: a,
    stats: {
      bookingsThisMonth: month.length,
      spendThisMonth: Math.round(month.reduce((s, b) => s + b.total, 0)),
      savedThisMonth: Math.round(month.reduce((s, b) => s + (b.publicTotal - b.total), 0)),
      teamSize: (await users.listByAgency(a.id)).length,
    },
    recent: mine.slice(0, 5),
    transactions: db.txs.filter((t) => t.agencyId === a.id).slice(0, 5),
  });
});

agency.get('/wallet', (req, res) => {
  const a = current(req);
  res.json({ balance: a.walletBalance, status: a.status, transactions: db.txs.filter((t) => t.agencyId === a.id) });
});

// Demo top-up: credits immediately. Replace with a real payment-gateway callback.
agency.post('/wallet/topup', (req, res) => {
  const a = current(req);
  if (a.status !== 'active') throw new HttpError(403, 'Your agency account is not active yet', 'AGENCY_NOT_ACTIVE');
  const { amount, method } = z.object({ amount: z.coerce.number().min(50).max(50000), method: z.enum(['zaincash', 'qicard', 'fastpay', 'bank']) }).parse(req.body);
  a.walletBalance = Math.round((a.walletBalance + amount) * 100) / 100;
  addTx({ agencyId: a.id, type: 'topup', amount, note: method, by: req.auth!.user.name });
  res.status(201).json({ balance: a.walletBalance });
});

agency.get('/team', async (req, res) => {
  const a = current(req);
  res.json((await users.listByAgency(a.id)).map(publicUser));
});

agency.post('/team', async (req, res) => {
  const a = current(req);
  const { name, email } = z.object({ name: z.string().trim().min(2).max(80), email: z.string().trim().toLowerCase().email() }).parse(req.body);
  if (await users.findByEmail(email)) throw new HttpError(409, 'This email is already registered', 'EMAIL_TAKEN');
  const temp = randomBytes(6).toString('base64url');
  const u = await users.create({ name, email, role: 'agency', agencyId: a.id, passwordHash: await bcrypt.hash(temp, 10) });
  res.status(201).json({ user: publicUser(u), tempPassword: temp });
});
