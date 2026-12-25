import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { users } from '../db/users';
import { agencies } from '../db/agencies';
import { HttpError, clearToken, issueToken, limit, publicUser } from '../lib/auth';
import { needPool } from '../db/users';
import type { User } from '../types';

export const auth = Router();

const email = z.string().trim().toLowerCase().email().max(120);
const password = z.string().min(8, 'Password must be at least 8 characters').max(72, 'Password is too long');
const name = z.string().trim().min(2).max(80);
const phone = z.string().trim().min(6).max(25);

const session = async (user: User) => ({ user: publicUser(user), agency: user.agencyId ? (await agencies.get(user.agencyId)) ?? null : null });

// Compared against when the email is unknown, so response time does not reveal which emails are registered.
const DUMMY_HASH = bcrypt.hashSync('rihla-dummy-password', 10);

auth.post('/register', limit(10, 60000, 'register'), async (req, res) => {
  const body = z.object({ name, email, password, phone: phone.optional() }).parse(req.body);
  if (await users.findByEmail(body.email)) throw new HttpError(409, 'This email is already registered', 'EMAIL_TAKEN');
  const user = await users.create({ name: body.name, email: body.email, phone: body.phone, role: 'visitor', passwordHash: await bcrypt.hash(body.password, 10) });
  issueToken(res, user);
  res.status(201).json(await session(user));
});

auth.post('/register-company', limit(5, 60000, 'register-company'), async (req, res) => {
  const body = z.object({
    companyName: name, licenseNo: z.string().trim().min(3).max(40), city: z.string().trim().min(2).max(40),
    phone, name, email, password,
  }).parse(req.body);
  if (await users.findByEmail(body.email)) throw new HttpError(409, 'This email is already registered', 'EMAIL_TAKEN');
  const agency = await agencies.create({ name: body.companyName, licenseNo: body.licenseNo, city: body.city, phone: body.phone, status: 'pending', discountPct: 0 });
  let user: User;
  try {
    user = await users.create({ name: body.name, email: body.email, phone: body.phone, role: 'agency', agencyId: agency.id, passwordHash: await bcrypt.hash(body.password, 10) });
  } catch (e) {
    await needPool().query('DELETE FROM agencies WHERE id = $1', [agency.id]);
    throw e;
  }
  issueToken(res, user);
  res.status(201).json(await session(user));
});

auth.post('/login', limit(10, 60000, 'login'), async (req, res) => {
  const body = z.object({ email, password: z.string().min(1) }).parse(req.body);
  const user = await users.findByEmail(body.email);
  // Same message for unknown email and wrong password.
  const valid = await bcrypt.compare(body.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid) {
    throw new HttpError(401, 'Email or password is incorrect', 'BAD_CREDENTIALS');
  }
  issueToken(res, user);
  res.json(await session(user));
});

auth.post('/logout', (_req, res) => {
  clearToken(res);
  res.json({ ok: true });
});

auth.get('/me', async (req, res) => {
  if (!req.auth) return res.json({ user: null, agency: null });
  res.json(await session(req.auth.user));
});
