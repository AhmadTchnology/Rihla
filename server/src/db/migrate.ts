import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { pool, ensureBootstrapAdmin } from './users';

/**
 * Idempotent migration runner. Applies the base schema.sql, then every
 * migrations/*.sql file in filename order that hasn't been applied yet
 * (tracked in schema_migrations). Runs automatically at server startup and
 * via `npm run db:migrate`, so a fresh empty Postgres needs zero manual setup.
 * All migration SQL must be idempotent (CREATE TABLE IF NOT EXISTS ...).
 */

export async function runMigrations(): Promise<void> {
  if (!pool) {
    console.warn('[db] DATABASE_URL not set - skipping migrations (in-memory mode)');
    return;
  }
  // One instance migrates at a time (rolling deploys can start two containers briefly).
  const lock = await pool.connect();
  try {
    await lock.query('SELECT pg_advisory_lock(727274)');
    await applyAll(lock);
  } finally {
    await lock.query('SELECT pg_advisory_unlock(727274)').catch(() => undefined);
    lock.release();
  }
  await ensureBootstrapAdmin();
}

async function applyAll(pool: Pick<import('pg').PoolClient, 'query'>): Promise<void> {
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`);

  // Base schema (idempotent CREATE TABLE IF NOT EXISTS statements).
  await pool.query(readFileSync(resolveSchemaPath(), 'utf8'));

  const migrationsDir = resolveMigrationsDir();
  const files = readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort();
  for (const file of files) {
    const done = await pool.query('SELECT 1 FROM schema_migrations WHERE name = $1', [file]);
    if (done.rowCount) continue;
    await pool.query('BEGIN');
    try {
      await pool.query(readFileSync(join(migrationsDir, file), 'utf8'));
      await pool.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
      await pool.query('COMMIT');
      console.log(`[db] applied migration ${file}`);
    } catch (err) {
      await pool.query('ROLLBACK');
      throw err;
    }
  }
}

function resolveSchemaPath(): string {
  const candidates = [
    join(__dirname, 'schema.sql'),
    join(__dirname, '..', 'db', 'schema.sql'),
    join(process.cwd(), 'src', 'db', 'schema.sql'),
    join(process.cwd(), 'server', 'src', 'db', 'schema.sql'),
  ];
  for (const p of candidates) {
    try { readFileSync(p); return p; } catch { /* try next */ }
  }
  throw new Error(`schema.sql not found (tried ${candidates.join(', ')})`);
}

function resolveMigrationsDir(): string {
  // Compiled: dist/db/migrate.js -> dist/migrations ; tsx/dev: src/db/migrate.ts -> src/migrations
  // In the Docker image the server folder is the app root, so also try <root>/migrations.
  const candidates = [
    join(__dirname, '..', 'migrations'),
    join(process.cwd(), 'migrations'),
    join(process.cwd(), 'server', 'migrations'),
  ];
  for (const dir of candidates) {
    try {
      readdirSync(dir);
      return dir;
    } catch { /* try next */ }
  }
  throw new Error(`migrations directory not found (tried ${candidates.join(', ')})`);
}

async function main() {
  if (!pool) {
    console.error('Set DATABASE_URL in server/.env first.');
    process.exit(1);
  }
  try {
    await runMigrations();
    console.log('Migrations applied.');
  } finally {
    await pool.end();
  }
}

// Run as CLI (`npm run db:migrate`); skipped when imported by the server.
if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
