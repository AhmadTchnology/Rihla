import { randomUUID } from 'crypto';
import type { Agency, Booking, PricingSettings, ServiceRequest, WalletTx } from './types';

/**
 * In-memory store for everything except users (and Fly4all offers/bookings,
 * which live in Postgres - see src/scrapers/fly4all/cache.ts and db/migrations).
 * Starts empty; data is created through the API, not seeded.
 */
export const db = {
  settings: { flightsAdjustPct: 0, hotelsAdjustPct: 0 } as PricingSettings,
  agencies: new Map<string, Agency>(),
  txs: [] as WalletTx[],
  bookings: [] as Booking[],
  requests: [] as ServiceRequest[],
};

export function addTx(tx: Omit<WalletTx, 'id' | 'createdAt'>) {
  const full: WalletTx = { ...tx, id: randomUUID(), createdAt: new Date().toISOString() };
  db.txs.unshift(full);
  return full;
}
