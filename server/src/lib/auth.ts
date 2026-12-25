import { timingSafeEqual } from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { agencies } from '../db/agencies';
import { users } from '../db/users';
import { HttpError } from './errors';
import type { Role, User } from '../types';

export { HttpError };
export const COOKIE = 'rihla_token';

const cookieOpts = () => ({
  httpOnly: true,
  sameSite: config.cookieSameSite,
  secure: config.isProd || config.cookieSameSite === 'none',
  path: '/',
});

export function issueToken(res: Response, user: User) {
  const token = jwt.sign({ sub: user.id }, config.jwtSecret, { expiresIn: '7d' });
  res.cookie(COOKIE, token, { ...cookieOpts(), maxAge: 7 * 86400000 });
}

export function clearToken(res: Response) {
  res.clearCookie(COOKIE, cookieOpts());
}

export async function loadViewer(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE];
  if (token) {
    try {
      const { sub } = jwt.verify(token, config.jwtSecret) as { sub: string };
      const user = await users.findById(sub);
      if (user) req.auth = { user, agency: user.agencyId ? await agencies.get(user.agencyId) : undefined };
    } catch (e) {
      // An invalid/expired token means "signed out". A database failure must not be hidden as that.
      if (!(e instanceof jwt.JsonWebTokenError) && !(e instanceof jwt.TokenExpiredError)) return next(e);
    }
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

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * The visitor's IP. Behind the Netlify edge proxy every request reaches Coolify from Netlify's
 * servers, so the proxy forwards the real IP in x-rihla-client-ip, signed with a shared secret.
 * Without the secret the header is ignored (it would be trivially spoofable).
 */
export function clientIp(req: Request): string {
  const secret = req.header('x-rihla-proxy-secret');
  const forwarded = req.header('x-rihla-client-ip');
  if (config.proxySecret && secret && forwarded && safeEqual(secret, config.proxySecret)) return forwarded.slice(0, 64);
  return req.ip ?? 'unknown';
}

/** In-memory fixed-window limiter. Replace with a shared store (Redis) if you run more than one API instance. */
const hits = new Map<string, { n: number; reset: number }>();
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
}, 60_000).unref();

export function limit(max: number, windowMs: number, name?: string) {
  const cap = max * Math.max(1, Number(process.env.RATE_LIMIT_MULTIPLIER ?? 1)); // raised in tests only
  return (req: Request, _res: Response, next: NextFunction) => {
    const key = `${clientIp(req)}:${name ?? req.baseUrl + req.path}`;
    const now = Date.now();
    const h = hits.get(key);
    if (!h || h.reset < now) hits.set(key, { n: 1, reset: now + windowMs });
    else if (++h.n > cap) throw new HttpError(429, 'Too many attempts. Try again in a minute.', 'RATE_LIMITED');
    next();
  };
}
