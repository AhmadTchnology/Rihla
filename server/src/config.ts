import 'dotenv/config';

const isProd = process.env.NODE_ENV === 'production';
const DEV_SECRET = 'dev-only-secret-change-me';

const list = (v: string | undefined): string[] =>
  (v ?? '').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);

export const config = {
  port: Number(process.env.PORT ?? 4697),
  jwtSecret: process.env.JWT_SECRET ?? DEV_SECRET,
  databaseUrl: process.env.DATABASE_URL ?? '',
  isProd,
  /** Origins allowed to call the API with cookies, e.g. https://rihlafly.netlify.app (comma separated). */
  corsOrigins: [
    ...list(process.env.CORS_ORIGINS),
    ...(isProd ? [] : ['http://localhost:5173', 'http://127.0.0.1:5173']),
  ],
  /** Number of reverse proxies in front of the API (Coolify/Traefik = 1). */
  trustProxy: Number(process.env.TRUST_PROXY ?? 1),
  /** Shared secret with the Netlify edge proxy so it can forward the real client IP safely. */
  proxySecret: process.env.API_PROXY_SECRET ?? '',
  cookieSameSite: (process.env.COOKIE_SAMESITE ?? 'lax') as 'lax' | 'strict' | 'none',
};

export function assertProductionConfig(): void {
  if (!isProd) return;
  const problems: string[] = [];
  if (config.jwtSecret === DEV_SECRET || config.jwtSecret.length < 32 || /change-me/i.test(config.jwtSecret)) {
    problems.push('JWT_SECRET must be a random string of at least 32 characters');
  }
  if (!config.databaseUrl) problems.push('DATABASE_URL is required');
  if (!config.corsOrigins.length) problems.push('CORS_ORIGINS must list your site origin(s), e.g. https://yourdomain.com');
  if (config.cookieSameSite === 'none' && !isProd) problems.push('COOKIE_SAMESITE=none requires HTTPS');
  if (problems.length) throw new Error(`Invalid production configuration:\n - ${problems.join('\n - ')}`);
}
