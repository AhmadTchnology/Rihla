import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { existsSync } from 'fs';
import { join } from 'path';
import { ZodError } from 'zod';
import { assertProductionConfig, config, databaseName } from './config';
import airportCheckRouter from './routes/airports';
import { runMigrations } from './db/migrate';
import { pool } from './db/users';
import { HttpError, loadViewer } from './lib/auth';
import { emailChannel } from './lib/mailer';
import { configuredProviders } from './lib/providers';
import { startBackgroundJobs, stopBackgroundJobs } from './lib/jobs';
import { admin } from './routes/admin';
import { agency } from './routes/agency';
import { auth } from './routes/auth';
import { bookingsRouter } from './routes/bookings';
import flights from './routes/flights';
import { search } from './routes/search';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());

  // Liveness (no dependencies): used by the Docker HEALTHCHECK.
  app.get('/health', (_req, res) => res.json({ ok: true }));

  // Origin allowlist (CORS + CSRF protection for cookie auth). Requests with no Origin header
  // (health checks, curl, server-to-server) are allowed; browsers always send one on cross-origin and POST requests.
  app.use((req, res, next) => {
    const origin = req.header('origin');
    const allowed = !origin || config.corsOrigins.includes(origin.replace(/\/+$/, '')) || origin === `${req.protocol}://${req.get('host')}`;
    if (origin && allowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Max-Age', '600');
    }
    if (!allowed) return res.status(403).json({ error: 'Origin not allowed', code: 'ORIGIN_NOT_ALLOWED' });
    if (req.method === 'OPTIONS') return res.status(204).end();
    next();
  });

  // Readiness (checks the database): for monitoring and Coolify's status page.
  app.get('/api/health', async (_req, res) => {
    try {
      await Promise.race([pool!.query('SELECT 1'), new Promise((_, rej) => setTimeout(() => rej(new Error('db timeout')), 3000))]);
      res.json({ ok: true, db: true, providers: configuredProviders().map((p) => p.name), email: emailChannel() });
    } catch {
      res.status(503).json({ ok: false, db: false });
    }
  });

  app.use('/api', loadViewer);
  app.use('/api/auth', auth);
  app.use('/api/bookings', bookingsRouter);
  app.use('/api/agency', agency);
  app.use('/api/admin', admin);
  app.use('/api/flights', flights);
  app.use('/api/fly4all', flights); // old path, kept so an already-deployed site keeps working
  app.use('/api/airports', airportCheckRouter);
  app.use('/api', search);
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found', 'NOT_FOUND')));

  // Optional: serve the built client when it sits next to the server (single-host setup).
  const dist = join(__dirname, '../../client/dist');
  if (existsSync(dist)) {
    app.use(express.static(dist, { maxAge: '7d', index: false }));
    app.use((req, res, next) => (req.method === 'GET' ? res.sendFile(join(dist, 'index.html')) : next()));
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      return res.status(400).json({ error: err.issues[0]?.message ?? 'Invalid input', code: 'BAD_INPUT', fields: err.issues.map((i) => i.path.join('.')) });
    }
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, code: err.code, ...err.extra });
    const e = err as { type?: string; status?: number };
    if (e?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Malformed request body', code: 'BAD_INPUT' });
    if (e?.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large', code: 'BAD_INPUT' });
    // A malformed id in a URL reaches Postgres as an invalid uuid.
    if ((err as { code?: string })?.code === '22P02') return res.status(404).json({ error: 'Not found', code: 'NOT_FOUND' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on our side', code: 'SERVER_ERROR' });
  });
  return app;
}

async function main() {
  assertProductionConfig();
  await runMigrations(); // idempotent; also ensures the bootstrap admin
  const app = createApp();

  const server = app.listen(config.port, '0.0.0.0', () => {
    console.log(`Rihla API listening on :${config.port} (providers ${configuredProviders().map((p) => p.name).join('+') || 'none'}, database ${databaseName()}, email via ${emailChannel()})`);
    if (config.isProd && emailChannel() === 'none') {
      console.error('[mail] WARNING: no email channel configured. Bookings will be saved but you will NOT be notified. Set SMTP_* or N8N_BOOKING_WEBHOOK_URL, and ADMIN_NOTIFY_EMAIL.');
    }
    if (config.isProd && !process.env.ADMIN_NOTIFY_EMAIL) console.error('[mail] WARNING: ADMIN_NOTIFY_EMAIL is not set.');
    startBackgroundJobs();
  });
  server.keepAliveTimeout = 65_000; // longer than common proxy idle timeouts (avoids sporadic 502s)
  server.headersTimeout = 70_000;

  let closing = false;
  const shutdown = (signal: string) => {
    if (closing) return;
    closing = true;
    console.log(`${signal} received, shutting down`);
    stopBackgroundJobs();
    server.close(() => { void pool?.end().finally(() => process.exit(0)); });
    setTimeout(() => process.exit(1), 15_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

process.on('unhandledRejection', (reason) => console.error('[unhandledRejection]', reason));

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
