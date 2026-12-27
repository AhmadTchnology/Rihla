import 'dotenv/config';

const isProd = process.env.NODE_ENV === 'production';
const DEV_SECRET = 'dev-only-secret-change-me';

const list = (v: string | undefined): string[] =>
  (v ?? '').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);

function withDbName(url: string, dbName: string): string {
  try {
    const u = new URL(url);
    u.pathname = `/${dbName}`;
    return u.toString();
  } catch {
    return url;
  }
}

export type FlightProvider = 'scraper' | 'api';
const rawProvider = (process.env.FLIGHT_PROVIDER ?? 'scraper').trim().toLowerCase();
const flightProvider: FlightProvider = rawProvider === 'api' || rawProvider === 'shati' ? 'api' : 'scraper';

const scraperDb = process.env.DATABASE_URL ?? '';
const apiDb = process.env.DATABASE_URL_API || (scraperDb ? withDbName(scraperDb, 'rihla-api') : '');

export const config = {
  port: Number(process.env.PORT ?? 4697),
  jwtSecret: process.env.JWT_SECRET ?? DEV_SECRET,
  /** Active database for the selected flight provider. */
  databaseUrl: flightProvider === 'api' ? apiDb : scraperDb,
  /** Explicit DB URLs (used for migration/bootstrap tooling). */
  databaseUrlScraper: scraperDb,
  databaseUrlApi: apiDb,
  flightProvider,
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

/** Database name from the active DATABASE_URL (best effort, for logs). */
export function databaseName(): string {
  try { return new URL(config.databaseUrl).pathname.replace(/^\//, '') || '?'; } catch { return '?'; }
}

export function assertProductionConfig(): void {
  if (!isProd) return;
  const problems: string[] = [];
  if (config.jwtSecret === DEV_SECRET || config.jwtSecret.length < 32 || /change-me/i.test(config.jwtSecret)) {
    problems.push('JWT_SECRET must be a random string of at least 32 characters');
  }
  if (!config.databaseUrl) {
    problems.push(config.flightProvider === 'api'
      ? 'DATABASE_URL_API (or DATABASE_URL) is required when FLIGHT_PROVIDER=api'
      : 'DATABASE_URL is required');
  }
  if (!config.corsOrigins.length) problems.push('CORS_ORIGINS must list your site origin(s), e.g. https://yourdomain.com');
  if (config.cookieSameSite === 'none' && !isProd) problems.push('COOKIE_SAMESITE=none requires HTTPS');
  if (problems.length) throw new Error(`Invalid production configuration:\n - ${problems.join('\n - ')}`);
}
