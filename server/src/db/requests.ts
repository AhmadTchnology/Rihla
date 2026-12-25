import { needPool } from './users';
import type { ServiceRequest } from '../types';

interface Row { id: string; service: string; name: string; phone: string; details: string; created_at: Date }
const map = (r: Row): ServiceRequest => ({ id: r.id, service: r.service, name: r.name, phone: r.phone, details: r.details, createdAt: r.created_at.toISOString() });

export const requests = {
  async create(r: { service: string; name: string; phone: string; details: string }): Promise<ServiceRequest> {
    const { rows } = await needPool().query<Row>(
      'INSERT INTO service_requests (service, name, phone, details) VALUES ($1,$2,$3,$4) RETURNING *',
      [r.service, r.name, r.phone, r.details],
    );
    return map(rows[0]);
  },
  async list(limit = 200): Promise<ServiceRequest[]> {
    const { rows } = await needPool().query<Row>('SELECT * FROM service_requests ORDER BY created_at DESC LIMIT $1', [limit]);
    return rows.map(map);
  },
  async count(): Promise<number> {
    const { rows } = await needPool().query<{ n: string }>(`SELECT count(*) AS n FROM service_requests WHERE status = 'new'`);
    return Number(rows[0].n);
  },
};
