import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { existsSync } from 'fs';
import { join } from 'path';
import { ZodError } from 'zod';
import { config } from './config';
import { ensureBootstrapAdmin } from './db/users';
import { HttpError, loadViewer } from './lib/auth';
import { auth } from './routes/auth';
import { search } from './routes/search';
import { bookings } from './routes/bookings';
import { agency } from './routes/agency';
import { admin } from './routes/admin';

async function main() {
  await ensureBootstrapAdmin();
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());
  app.use('/api', loadViewer);

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', auth);
  app.use('/api/bookings', bookings);
  app.use('/api/agency', agency);
  app.use('/api/admin', admin);
  app.use('/api', search);
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found', 'NOT_FOUND')));

  // Serve the built client when it exists (npm run build, then npm start).
  const dist = join(__dirname, '../../client/dist');
  if (existsSync(dist)) {
    app.use(express.static(dist, { maxAge: '7d', index: false }));
    app.use((req, res, next) => (req.method === 'GET' ? res.sendFile(join(dist, 'index.html')) : next()));
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      return res.status(400).json({ error: err.issues[0]?.message ?? 'Invalid input', code: 'BAD_INPUT', fields: err.issues.map((i) => i.path.join('.')) });
    }
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, code: err.code });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on our side', code: 'SERVER_ERROR' });
  });

  app.listen(config.port, () => console.log(`Rihla API on http://localhost:${config.port}${config.databaseUrl ? ' (Postgres users)' : ' (in-memory users)'}`));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
