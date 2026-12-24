import type { PoolClient } from 'pg';
import { needPool } from './users';
import { HttpError } from '../lib/errors';
import type { Agency, AgencyStatus, WalletTx } from '../types';

interface AgencyRow {
  id: string; name: string; license_no: string; city: string; phone: string; status: AgencyStatus;
  discount_pct: string; wallet_balance: string; created_at: Date;
}
const toAgency = (r: AgencyRow): Agency => ({
  id: r.id, name: r.name, licenseNo: r.license_no, city: r.city, phone: r.phone, status: r.status,
  discountPct: Number(r.discount_pct), walletBalance: Number(r.wallet_balance), createdAt: r.created_at.toISOString(),
});

interface TxRow { id: string; agency_id: string; type: WalletTx['type']; amount: string; note: string; created_by: string; created_at: Date }
const toTx = (r: TxRow): WalletTx => ({
  id: r.id, agencyId: r.agency_id, type: r.type, amount: Number(r.amount), note: r.note, by: r.created_by, createdAt: r.created_at.toISOString(),
});

export interface TopupRequest {
  id: string; agencyId: string; agencyName?: string; amount: number; method: string; reference: string;
  status: 'pending' | 'approved' | 'rejected'; createdBy: string; createdAt: string; resolvedAt: string | null;
}
interface TopupRow { id: string; agency_id: string; agency_name?: string; amount: string; method: string; reference: string; status: TopupRequest['status']; created_by: string; created_at: Date; resolved_at: Date | null }
const toTopup = (r: TopupRow): TopupRequest => ({
  id: r.id, agencyId: r.agency_id, agencyName: r.agency_name, amount: Number(r.amount), method: r.method, reference: r.reference,
  status: r.status, createdBy: r.created_by, createdAt: r.created_at.toISOString(), resolvedAt: r.resolved_at?.toISOString() ?? null,
});

export const agencies = {
  async get(id: string): Promise<Agency | undefined> {
    const { rows } = await needPool().query<AgencyRow>('SELECT * FROM agencies WHERE id = $1', [id]);
    return rows[0] ? toAgency(rows[0]) : undefined;
  },

  async list(): Promise<Array<Agency & { bookings: number }>> {
    const { rows } = await needPool().query<AgencyRow & { bookings: string }>(
      `SELECT a.*, (SELECT count(*) FROM fly4all_bookings b WHERE b.agency_id = a.id AND b.status <> 'cancelled') AS bookings
         FROM agencies a ORDER BY a.created_at DESC`,
    );
    return rows.map((r) => ({ ...toAgency(r), bookings: Number(r.bookings) }));
  },

  async create(a: { name: string; licenseNo: string; city: string; phone: string; status: AgencyStatus; discountPct: number }): Promise<Agency> {
    const { rows } = await needPool().query<AgencyRow>(
      `INSERT INTO agencies (name, license_no, city, phone, status, discount_pct) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [a.name, a.licenseNo, a.city, a.phone, a.status, a.discountPct],
    );
    return toAgency(rows[0]);
  },

  async update(id: string, patch: { status?: AgencyStatus; discountPct?: number }): Promise<Agency | undefined> {
    const { rows } = await needPool().query<AgencyRow>(
      `UPDATE agencies SET status = COALESCE($2, status), discount_pct = COALESCE($3, discount_pct) WHERE id = $1 RETURNING *`,
      [id, patch.status ?? null, patch.discountPct ?? null],
    );
    return rows[0] ? toAgency(rows[0]) : undefined;
  },

  async transactions(agencyId: string, limit = 200): Promise<WalletTx[]> {
    const { rows } = await needPool().query<TxRow>(
      'SELECT * FROM wallet_transactions WHERE agency_id = $1 ORDER BY created_at DESC LIMIT $2', [agencyId, limit],
    );
    return rows.map(toTx);
  },

  /**
   * Atomically change a wallet balance and write the ledger row. Pass `client` to run inside
   * the caller's transaction (e.g. while creating a booking). Never lets the balance go negative.
   */
  async moveMoney(
    agencyId: string, amount: number, type: WalletTx['type'], note: string, by: string, client?: PoolClient,
  ): Promise<number> {
    const own = client ?? (await needPool().connect());
    try {
      if (!client) await own.query('BEGIN');
      const cur = await own.query<{ wallet_balance: string }>('SELECT wallet_balance FROM agencies WHERE id = $1 FOR UPDATE', [agencyId]);
      if (!cur.rows[0]) throw new HttpError(404, 'Agency not found', 'NOT_FOUND');
      const next = Math.round((Number(cur.rows[0].wallet_balance) + amount) * 100) / 100;
      if (next < 0) throw new HttpError(402, 'The wallet balance is not enough', 'INSUFFICIENT_BALANCE');
      await own.query('UPDATE agencies SET wallet_balance = $2 WHERE id = $1', [agencyId, next]);
      await own.query(
        'INSERT INTO wallet_transactions (agency_id, type, amount, note, created_by) VALUES ($1,$2,$3,$4,$5)',
        [agencyId, type, amount, note, by],
      );
      if (!client) await own.query('COMMIT');
      return next;
    } catch (e) {
      if (!client) await own.query('ROLLBACK').catch(() => undefined);
      throw e;
    } finally {
      if (!client) own.release();
    }
  },

  async createTopupRequest(agencyId: string, amount: number, method: string, reference: string, by: string): Promise<TopupRequest> {
    const { rows } = await needPool().query<TopupRow>(
      `INSERT INTO wallet_topup_requests (agency_id, amount, method, reference, created_by) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [agencyId, amount, method, reference, by],
    );
    return toTopup(rows[0]);
  },

  async listTopups(opts: { agencyId?: string; status?: string } = {}): Promise<TopupRequest[]> {
    const { rows } = await needPool().query<TopupRow>(
      `SELECT t.*, a.name AS agency_name FROM wallet_topup_requests t JOIN agencies a ON a.id = t.agency_id
        WHERE ($1::uuid IS NULL OR t.agency_id = $1) AND ($2::text IS NULL OR t.status = $2)
        ORDER BY t.created_at DESC LIMIT 200`,
      [opts.agencyId ?? null, opts.status ?? null],
    );
    return rows.map(toTopup);
  },

  /** Approve or reject a pending top-up. Approval credits the wallet in the same transaction. */
  async resolveTopup(id: string, approve: boolean, by: string): Promise<TopupRequest> {
    const client = await needPool().connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<TopupRow>('SELECT * FROM wallet_topup_requests WHERE id = $1 FOR UPDATE', [id]);
      const t = rows[0];
      if (!t) throw new HttpError(404, 'Top-up request not found', 'NOT_FOUND');
      if (t.status !== 'pending') throw new HttpError(409, 'This request was already handled', 'ALREADY_HANDLED');
      if (approve) await agencies.moveMoney(t.agency_id, Number(t.amount), 'topup', `${t.method}${t.reference ? ` · ${t.reference}` : ''}`, by, client);
      const upd = await client.query<TopupRow>(
        `UPDATE wallet_topup_requests SET status = $2, resolved_at = now(), resolved_by = $3 WHERE id = $1 RETURNING *`,
        [id, approve ? 'approved' : 'rejected', by],
      );
      await client.query('COMMIT');
      return toTopup(upd.rows[0]);
    } catch (e) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw e;
    } finally {
      client.release();
    }
  },
};
