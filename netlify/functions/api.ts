import type { Handler, HandlerEvent, HandlerContext } from '@netlify/functions';
import serverless from 'serverless-http';
import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { config } from '../../server/src/config';
import { seedUsers } from '../../server/src/db/users';
import { HttpError, loadViewer } from '../../server/src/lib/auth';
import { auth } from '../../server/src/routes/auth';
import { search } from '../../server/src/routes/search';
import { bookings } from '../../server/src/routes/bookings';
import { agency } from '../../server/src/routes/agency';
import { admin } from '../../server/src/routes/admin';

// Create Express app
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

// Error handling
import { ZodError } from 'zod';
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err instanceof ZodError) {
    return res.status(400).json({ error: err.issues[0]?.message ?? 'Invalid input', code: 'BAD_INPUT', fields: err.issues.map((i) => i.path.join('.')) });
  }
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, code: err.code });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on our side', code: 'SERVER_ERROR' });
});

// Initialize database (run once per cold start)
let initialized = false;
async function init() {
  if (!initialized) {
    await seedUsers();
    initialized = true;
  }
}

// Netlify Function handler
const serverlessHandler = serverless(app);

export const handler: Handler = async (event: HandlerEvent, context: HandlerContext) => {
  await init();
  return serverlessHandler(event, context) as Promise<ReturnType<Handler>>;
};