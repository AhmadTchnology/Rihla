import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { db } from '../store';
import { users } from '../db/users';
import type { Role, User } from '../types';

export const COOKIE = 'rihla_token';

export function issueToken(res: Response, user: User) {
  const token = jwt.sign({ sub: user.id }, config.jwtSecret, { expiresIn: '7d' });
  res.cookie(COOKIE, token, {
    httpOnly: true, sameSite: 'lax', secure: config.isProd, maxAge: 7 * 86400000, path: '/',
  });
}

export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}

export async function loadViewer(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE];
  if (token) {
    try {
      const { sub } = jwt.verify(token, config.jwtSecret) as { sub: string };
      const user = await users.findById(sub);
      if (user) req.auth = { user, agency: user.agencyId ? db.agencies.get(user.agencyId) : undefined };
    } catch { /* invalid or expired token: treat as signed out */ }
  }
  next();
}

export const requireRole = (...roles: Role[]) => (req: Request, _res: Response, next: NextFunction) => {
  if (!req.auth) throw new HttpError(401, 'Sign in to continue', 'UNAUTHENTICATED');
  if (!roles.includes(req.auth.user.role)) throw new HttpError(403, 'You do not have access to this page', 'FORBIDDEN');
  next();
};

export const publicUser = (u: User) => ({
  id: u.id, email: u.email, name: u.name, phone: u.phone, role: u.role, agencyId: u.agencyId, createdAt: u.createdAt,
});

/** Tiny in-memory limiter for sign-in attempts. Swap for a shared store when running more than one instance. */
const hits = new Map<string, { n: number; reset: number }>();
export function limit(max: number, windowMs: number) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const key = `${req.ip}:${req.path}`;
    const now = Date.now();
    const h = hits.get(key);
    if (!h || h.reset < now) hits.set(key, { n: 1, reset: now + windowMs });
    else if (++h.n > max) throw new HttpError(429, 'Too many attempts. Try again in a minute.', 'RATE_LIMITED');
    next();
  };
}
