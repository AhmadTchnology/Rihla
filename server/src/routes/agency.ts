import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'crypto';
import { z } from 'zod';
import { agencies } from '../db/agencies';
import { bookings, toClientBooking } from '../db/fly4allBookings';
import { users } from '../db/users';
import { HttpError, limit, publicUser, requireRole } from '../lib/auth';
import { sendAdminNotice, esc } from '../lib/mailer';

export const agency = Router();
agency.use(requireRole('agency'));

function current(req: Express.Request) {
  const a = req.auth?.agency;
  if (!a) throw new HttpError(404, 'No agency is linked to this account', 'NOT_FOUND');
  return a;
}

agency.get('/overview', async (req, res) => {
  const a = current(req);
  const month = await bookings.agencyMonth(a.id);
  res.json({
    agency: a,
    stats: { bookingsThisMonth: month.bookings, spendThisMonth: month.spend, savedThisMonth: month.saved, teamSize: (await users.listByAgency(a.id)).length },
    recent: (await bookings.list({ agencyId: a.id, limit: 5 })).map(toClientBooking),
    transactions: (await agencies.transactions(a.id, 5)),
  });
});

agency.get('/wallet', async (req, res) => {
  const a = current(req);
  res.json({
    balance: a.walletBalance, status: a.status,
    transactions: await agencies.transactions(a.id),
    pendingTopups: await agencies.listTopups({ agencyId: a.id, status: 'pending' }),
  });
});

/**
 * Top-ups are requests, not credits: nothing is added to the wallet until the admin confirms the money arrived
 * (bank transfer, ZainCash, ...) and approves the request in the dashboard.
 */
agency.post('/wallet/topup', limit(5, 60_000, 'agency-topup'), async (req, res) => {
  const a = current(req);
  if (a.status !== 'active') throw new HttpError(403, 'Your agency account is not active yet', 'AGENCY_NOT_ACTIVE');
  const body = z.object({
    amount: z.coerce.number().min(50).max(50000),
    method: z.enum(['zaincash', 'qicard', 'fastpay', 'bank']),
    reference: z.string().trim().max(80).default(''),
  }).parse(req.body);
  const t = await agencies.createTopupRequest(a.id, body.amount, body.method, body.reference, req.auth!.user.name);
  void sendAdminNotice(
    `[Rihla] Wallet top-up request: ${a.name} USD ${body.amount}`,
    `<p><b>${esc(a.name)}</b> asked to add <b>USD ${body.amount}</b> to its wallet via ${esc(body.method)}.${body.reference ? ` Payment reference: ${esc(body.reference)}.` : ''}</p><p>Confirm the money arrived, then approve it in the admin dashboard (Agencies).</p>`,
  );
  res.status(201).json({ request: t });
});

agency.get('/team', async (req, res) => {
  const a = current(req);
  res.json((await users.listByAgency(a.id)).map(publicUser));
});

agency.post('/team', limit(10, 60_000, 'agency-team'), async (req, res) => {
  const a = current(req);
  const { name, email } = z.object({ name: z.string().trim().min(2).max(80), email: z.string().trim().toLowerCase().email() }).parse(req.body);
  if (await users.findByEmail(email)) throw new HttpError(409, 'This email is already registered', 'EMAIL_TAKEN');
  const temp = randomBytes(9).toString('base64url');
  const u = await users.create({ name, email, role: 'agency', agencyId: a.id, passwordHash: await bcrypt.hash(temp, 10) });
  res.status(201).json({ user: publicUser(u), tempPassword: temp });
});
