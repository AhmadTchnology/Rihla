import { randomUUID } from 'crypto';
import { Pool } from 'pg';
import bcrypt from 'bcryptjs';
import { config } from '../config';
import { AGENCY_IDS } from '../store';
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

export const pool = config.databaseUrl ? new Pool({ connectionString: config.databaseUrl }) : null;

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

/** Demo accounts. Change or remove before going live. */
export async function seedUsers() {
  const demo: Array<[string, string, string, User['role'], string?]> = [
    ['admin@rihla.iq', 'Admin@12345', 'Rihla Admin', 'admin'],
    ['agency@rihla.iq', 'Agency@12345', 'Zainab Ali', 'agency', AGENCY_IDS.baghdadWings],
    ['visitor@rihla.iq', 'Visitor@12345', 'Omar Hassan', 'visitor'],
  ];
  for (const [email, password, name, role, agencyId] of demo) {
    if (await users.findByEmail(email)) continue;
    await users.create({ email, name, role, agencyId, passwordHash: await bcrypt.hash(password, 10) });
  }
}
