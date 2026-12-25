import { randomUUID } from 'crypto';
import { Pool } from 'pg';
import bcrypt from 'bcryptjs';
import { config } from '../config';
import type { User } from '../types';

export type NewUser = Omit<User, 'id' | 'createdAt'>;

export interface UserRepo {
  findByEmail(email: string): Promise<User | undefined>;
  findById(id: string): Promise<User | undefined>;
  create(u: NewUser): Promise<User>;
  list(): Promise<User[]>;
  listByAgency(agencyId: string): Promise<User[]>;
}

class MemoryUsers implements UserRepo {
  private rows = new Map<string, User>();
  async findByEmail(email: string) {
    return [...this.rows.values()].find((u) => u.email === email.toLowerCase());
  }
  async findById(id: string) { return this.rows.get(id); }
  async create(u: NewUser) {
    const user: User = { ...u, email: u.email.toLowerCase(), id: randomUUID(), createdAt: new Date().toISOString() };
    this.rows.set(user.id, user);
    return user;
  }
  async list() { return [...this.rows.values()]; }
  async listByAgency(agencyId: string) { return [...this.rows.values()].filter((u) => u.agencyId === agencyId); }
}

export const pool = config.databaseUrl
  ? new Pool({
      connectionString: config.databaseUrl,
      max: Number(process.env.PG_POOL_MAX ?? 10),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      ssl: process.env.PGSSL === 'require' ? { rejectUnauthorized: process.env.PGSSL_REJECT_UNAUTHORIZED !== 'false' } : undefined,
    })
  : null;

// An idle client dropping (Postgres restart / failover) must not crash the process.
pool?.on('error', (err) => console.error('[db] idle client error:', err.message));

export function needPool(): Pool {
  if (!pool) throw new Error('DATABASE_URL is not configured');
  return pool;
}

interface Row {
  id: string; email: string; name: string; phone: string | null; role: User['role'];
  agency_id: string | null; password_hash: string; created_at: Date;
}
const fromRow = (r: Row): User => ({
  id: r.id, email: r.email, name: r.name, phone: r.phone ?? undefined, role: r.role,
  agencyId: r.agency_id ?? undefined, passwordHash: r.password_hash, createdAt: r.created_at.toISOString(),
});

class PgUsers implements UserRepo {
  constructor(private pool: Pool) {}
  async findByEmail(email: string) {
    const { rows } = await this.pool.query<Row>('SELECT * FROM users WHERE email = $1', [email.toLowerCase()]);
    return rows[0] ? fromRow(rows[0]) : undefined;
  }
  async findById(id: string) {
    const { rows } = await this.pool.query<Row>('SELECT * FROM users WHERE id = $1', [id]);
    return rows[0] ? fromRow(rows[0]) : undefined;
  }
  async create(u: NewUser) {
    const { rows } = await this.pool.query<Row>(
      `INSERT INTO users (email, name, phone, role, agency_id, password_hash)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [u.email.toLowerCase(), u.name, u.phone ?? null, u.role, u.agencyId ?? null, u.passwordHash],
    );
    return fromRow(rows[0]);
  }
  async list() {
    const { rows } = await this.pool.query<Row>('SELECT * FROM users ORDER BY created_at DESC');
    return rows.map(fromRow);
  }
  async listByAgency(agencyId: string) {
    const { rows } = await this.pool.query<Row>('SELECT * FROM users WHERE agency_id = $1 ORDER BY created_at', [agencyId]);
    return rows.map(fromRow);
  }
}

export const users: UserRepo = pool ? new PgUsers(pool) : new MemoryUsers();

/**
 * Bootstrap admin so a fresh deployment can be administered. Runs at startup and
 * only creates the account when no admin exists yet. In production both
 * ADMIN_EMAIL and a strong ADMIN_PASSWORD (10+ chars) are required; there is
 * no built-in default password.
 */
export async function ensureBootstrapAdmin() {
  const existing = await users.list().catch(() => []);
  if (existing.some((u) => u.role === 'admin')) return;

  const email = (process.env.ADMIN_EMAIL ?? (config.isProd ? '' : 'admin@rihla.iq')).toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? (config.isProd ? '' : 'Admin@12345');
  const weak = password.length < 10 || /^(change-me|admin@12345|password)/i.test(password);
  if (!email || (config.isProd && weak)) {
    console.error('[admin] No admin user exists. Set ADMIN_EMAIL and a strong ADMIN_PASSWORD (10+ chars) and restart.');
    if (config.isProd) throw new Error('Refusing to start without an admin account in production');
    return;
  }
  if (await users.findByEmail(email)) return;
  await users.create({
    email, name: process.env.ADMIN_NAME ?? 'Rihla Admin', phone: process.env.ADMIN_PHONE || undefined,
    role: 'admin', passwordHash: await bcrypt.hash(password, 12),
  });
  console.log(`Bootstrap admin created: ${email}`);
}
