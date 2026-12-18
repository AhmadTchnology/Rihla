import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { users } from '../db/users';
import { db } from '../store';
import { COOKIE, HttpError, issueToken, limit, publicUser } from '../lib/auth';
import type { Agency, User } from '../types';

export const auth = Router();

const email = z.string().trim().toLowerCase().email().max(120);
const password = z.string().min(8, 'Password must be at least 8 characters').max(100);
const name = z.string().trim().min(2).max(80);
const phone = z.string().trim().min(6).max(25);

const session = (user: User) => ({ user: publicUser(user), agency: user.agencyId ? db.agencies.get(user.agencyId) ?? null : null });

auth.post('/register', limit(10, 60000), async (req, res) => {
  const body = z.object({ name, email, password, phone: phone.optional() }).parse(req.body);
  if (await users.findByEmail(body.email)) throw new HttpError(409, 'This email is already registered', 'EMAIL_TAKEN');
  const user = await users.create({ name: body.name, email: body.email, phone: body.phone, role: 'visitor', passwordHash: await bcrypt.hash(body.password, 10) });
  issueToken(res, user);
  res.status(201).json(session(user));
});

auth.post('/register-company', limit(5, 60000), async (req, res) => {
  const body = z.object({
    companyName: name, licenseNo: z.string().trim().min(3).max(40), city: z.string().trim().min(2).max(40),
    phone, name, email, password,
  }).parse(req.body);
  if (await users.findByEmail(body.email)) throw new HttpError(409, 'This email is already registered', 'EMAIL_TAKEN');
  const agency: Agency = {
    id: randomUUID(), name: body.companyName, licenseNo: body.licenseNo, city: body.city, phone: body.phone,
    status: 'pending', discountPct: 0, walletBalance: 0, createdAt: new Date().toISOString(),
  };
  db.agencies.set(agency.id, agency);
  const user = await users.create({ name: body.name, email: body.email, phone: body.phone, role: 'agency', agencyId: agency.id, passwordHash: await bcrypt.hash(body.password, 10) });
  issueToken(res, user);
  res.status(201).json(session(user));
});

auth.post('/login', limit(10, 60000), async (req, res) => {
  const body = z.object({ email, password: z.string().min(1) }).parse(req.body);
  const user = await users.findByEmail(body.email);
  // Same message for unknown email and wrong password.
  if (!user || !(await bcrypt.compare(body.password, user.passwordHash))) {
    throw new HttpError(401, 'Email or password is incorrect', 'BAD_CREDENTIALS');
  }
  issueToken(res, user);
  res.json(session(user));
});

auth.post('/logout', (_req, res) => {
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
});

auth.get('/me', (req, res) => {
  if (!req.auth) return res.json({ user: null, agency: null });
  res.json(session(req.auth.user));
});
