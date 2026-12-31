import type { PoolClient } from 'pg';
import { airports } from '../data/airports';
import { needPool } from './users';
import type { Booking } from '../types';
import type { FlightOffer, ProviderName } from '../types';

export type BookingStatus = 'confirmed' | 'ticketed' | 'cancelled';

export interface BookingPassenger {
  type: 'adult' | 'child' | 'infant';
  title: string;
  firstName: string;
  lastName: string;
  dob: string;
  passport: string;
  passportExpiry?: string;
  nationality: string;
}

export type OfferSnapshot = FlightOffer & { departDate: string; inbound?: FlightOffer & { departDate: string } };

export interface ProviderInfo {
  providers: ProviderName[]; statuses: string[]; pnrs: string[]; etickets: string[]; pdfUrls: string[];
  problem: boolean; checkedAt: string;
  /** Consecutive failed status checks, and whether checking was given up. */
  failures?: number; lookupStopped?: boolean;
}


export interface BookingRecord {
  id: string;
  reference: string;
  status: BookingStatus;
  offerId: string;
  returnOfferId: string | null;
  offer: OfferSnapshot;
  passengers: BookingPassenger[];
  pax: { adults: number; children: number; infants: number };
  contact: { name: string; email: string; phone: string };
  basePrice: number;
  markupPercent: number;
  publicPrice: number;
  finalPrice: number;
  currency: string;
  payment: string;
  agencyId: string | null;
  userId: string | null;
  walletCharged: number;
  walletRefunded: boolean;
  adminEmailSentAt: string | null;
  customerEmailSentAt: string | null;
  emailAttempts: number;
  lastEmailError: string | null;
  adminNotes: string;
  /** Provider order ids, one per leg (column shati_order_ids). Admin-visible. */
  orderIds: string[];
  providerInfo: Partial<ProviderInfo>;
  createdAt: string;
}

interface Row {
  id: string; reference: string; status: BookingStatus; offer_id: string; return_offer_id: string | null;
  offer_snapshot: OfferSnapshot; passengers: BookingPassenger[];
  pax_adults: number; pax_children: number; pax_infants: number;
  contact_name: string; contact_email: string; contact_phone: string;
  base_price: string; markup_percent: string; public_price: string | null; final_price: string; currency: string;
  payment: string; agency_id: string | null; user_id: string | null;
  wallet_charged: string; wallet_refunded: boolean;
  admin_email_sent_at: Date | null; customer_email_sent_at: Date | null; email_attempts: number; last_email_error: string | null;
  admin_notes: string; shati_order_ids?: string[] | null; provider_info?: Partial<ProviderInfo> | null; created_at: Date;
}

const toRecord = (r: Row): BookingRecord => ({
  id: r.id, reference: r.reference, status: r.status, offerId: r.offer_id, returnOfferId: r.return_offer_id,
  offer: r.offer_snapshot, passengers: r.passengers,
  pax: { adults: r.pax_adults, children: r.pax_children, infants: r.pax_infants },
  contact: { name: r.contact_name, email: r.contact_email, phone: r.contact_phone },
  basePrice: Number(r.base_price), markupPercent: Number(r.markup_percent),
  publicPrice: Number(r.public_price ?? r.final_price), finalPrice: Number(r.final_price), currency: r.currency,
  payment: r.payment, agencyId: r.agency_id, userId: r.user_id,
  walletCharged: Number(r.wallet_charged), walletRefunded: r.wallet_refunded,
  adminEmailSentAt: r.admin_email_sent_at?.toISOString() ?? null,
  customerEmailSentAt: r.customer_email_sent_at?.toISOString() ?? null,
  emailAttempts: r.email_attempts, lastEmailError: r.last_email_error, adminNotes: r.admin_notes,
  orderIds: r.shati_order_ids ?? [],
  providerInfo: r.provider_info ?? {},
  createdAt: r.created_at.toISOString(),
});

export interface NewBooking {
  reference: string;
  offerId: string; returnOfferId: string | null; snapshot: OfferSnapshot;
  passengers: BookingPassenger[]; pax: BookingRecord['pax'];
  contact: BookingRecord['contact'];
  basePrice: number; markupPercent: number; publicPrice: number; finalPrice: number; currency: string;
  payment: string; agencyId: string | null; userId: string | null; walletCharged: number; idempotencyKey: string | null;
  orderIds?: string[];
  providerInfo?: ProviderInfo;
}

export const bookings = {
  async insert(client: PoolClient, b: NewBooking): Promise<BookingRecord> {
    const { rows } = await client.query<Row>(
      `INSERT INTO fly4all_bookings
         (reference, offer_id, return_offer_id, offer_snapshot, passengers, pax_adults, pax_children, pax_infants,
          contact_name, contact_email, contact_phone, base_price, markup_percent, public_price, final_price, currency,
          payment, agency_id, user_id, wallet_charged, idempotency_key, shati_order_ids, provider_info)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23) RETURNING *`,
      [b.reference, b.offerId, b.returnOfferId, JSON.stringify(b.snapshot), JSON.stringify(b.passengers),
        b.pax.adults, b.pax.children, b.pax.infants, b.contact.name, b.contact.email.toLowerCase(), b.contact.phone,
        b.basePrice, b.markupPercent, b.publicPrice, b.finalPrice, b.currency, b.payment, b.agencyId, b.userId,
        b.walletCharged, b.idempotencyKey, b.orderIds ?? [], JSON.stringify(b.providerInfo ?? {})],
    );
    return toRecord(rows[0]);
  },

  /** Confirmed bookings from the last week that the providers have not finished ticketing. */
  async awaitingTickets(limit: number): Promise<BookingRecord[]> {
    const { rows } = await needPool().query<Row>(
      `SELECT * FROM fly4all_bookings
        WHERE status = 'confirmed' AND cardinality(shati_order_ids) > 0 AND created_at > now() - interval '7 days'
        ORDER BY created_at DESC LIMIT $1`, [limit],
    );
    return rows.map(toRecord);
  },

  async setProviderInfo(id: string, info: ProviderInfo): Promise<void> {
    await needPool().query('UPDATE fly4all_bookings SET provider_info = $2 WHERE id = $1', [id, JSON.stringify(info)]);
  },

  /** Only a confirmed booking can become ticketed, so a concurrent cancellation wins. */
  async setTicketed(id: string): Promise<boolean> {
    const res = await needPool().query(
      `UPDATE fly4all_bookings SET status = 'ticketed', ticketed_at = now() WHERE id = $1 AND status = 'confirmed'`, [id],
    );
    return (res.rowCount ?? 0) > 0;
  },

  async byRef(reference: string): Promise<BookingRecord | null> {
    const { rows } = await needPool().query<Row>('SELECT * FROM fly4all_bookings WHERE reference = $1', [reference.toUpperCase()]);
    return rows[0] ? toRecord(rows[0]) : null;
  },

  async byIdempotencyKey(key: string): Promise<BookingRecord | null> {
    const { rows } = await needPool().query<Row>('SELECT * FROM fly4all_bookings WHERE idempotency_key = $1', [key]);
    return rows[0] ? toRecord(rows[0]) : null;
  },

  async list(filter: { userId?: string; agencyId?: string; limit?: number } = {}): Promise<BookingRecord[]> {
    const { rows } = await needPool().query<Row>(
      `SELECT * FROM fly4all_bookings
        WHERE ($1::uuid IS NULL OR user_id = $1) AND ($2::uuid IS NULL OR agency_id = $2)
        ORDER BY created_at DESC LIMIT $3`,
      [filter.userId ?? null, filter.agencyId ?? null, filter.limit ?? 500],
    );
    return rows.map(toRecord);
  },

  /** Booking that is not yet confirmed to the admin by email (for the retry worker). */
  async unsent(limit = 20): Promise<BookingRecord[]> {
    const { rows } = await needPool().query<Row>(
      `SELECT * FROM fly4all_bookings
        WHERE admin_email_sent_at IS NULL AND status <> 'cancelled' AND created_at > now() - interval '7 days' AND email_attempts < 30
        ORDER BY created_at LIMIT $1`, [limit],
    );
    return rows.map(toRecord);
  },

  async unsentCount(): Promise<number> {
    const { rows } = await needPool().query<{ n: string }>(
      `SELECT count(*) AS n FROM fly4all_bookings WHERE admin_email_sent_at IS NULL AND status <> 'cancelled'`,
    );
    return Number(rows[0].n);
  },

  async markEmail(id: string, r: { adminSent: boolean; customerSent: boolean; error: string | null }): Promise<void> {
    await needPool().query(
      `UPDATE fly4all_bookings SET
         email_attempts = email_attempts + 1,
         last_email_error = $2,
         admin_email_sent_at = CASE WHEN $3 THEN COALESCE(admin_email_sent_at, now()) ELSE admin_email_sent_at END,
         customer_email_sent_at = CASE WHEN $4 THEN COALESCE(customer_email_sent_at, now()) ELSE customer_email_sent_at END
       WHERE id = $1`,
      [id, r.error, r.adminSent, r.customerSent],
    );
    await needPool().query(
      `INSERT INTO fly4all_email_log (booking_id, kind, ok, error) VALUES ($1,'admin',$2,$4), ($1,'customer',$3,$4)`,
      [id, r.adminSent, r.customerSent, r.error],
    ).catch(() => undefined);
  },

  async setNotes(reference: string, notes: string): Promise<void> {
    await needPool().query('UPDATE fly4all_bookings SET admin_notes = $2 WHERE reference = $1', [reference, notes]);
  },

  /** Daily counts and revenue for the admin overview. */
  async overview(): Promise<{ total: number; revenue: number; days: Array<{ date: string; bookings: number; revenue: number }> }> {
    const db = needPool();
    const tot = await db.query<{ n: string; rev: string }>(
      `SELECT count(*) AS n, COALESCE(sum(final_price), 0) AS rev FROM fly4all_bookings WHERE status <> 'cancelled'`,
    );
    const per = await db.query<{ d: string; n: string; rev: string }>(
      `SELECT to_char(created_at at time zone 'utc', 'YYYY-MM-DD') AS d, count(*) AS n, COALESCE(sum(final_price),0) AS rev
         FROM fly4all_bookings WHERE status <> 'cancelled' AND created_at > now() - interval '14 days' GROUP BY 1`,
    );
    const map = new Map(per.rows.map((r) => [r.d, r]));
    const days = Array.from({ length: 14 }, (_, i) => {
      const d = new Date(Date.now() - (13 - i) * 86400000).toISOString().slice(0, 10);
      const r = map.get(d);
      return { date: d, bookings: Number(r?.n ?? 0), revenue: Math.round(Number(r?.rev ?? 0)) };
    });
    return { total: Number(tot.rows[0].n), revenue: Math.round(Number(tot.rows[0].rev)), days };
  },

  async agencyMonth(agencyId: string): Promise<{ bookings: number; spend: number; saved: number }> {
    const { rows } = await needPool().query<{ n: string; spend: string; saved: string }>(
      `SELECT count(*) AS n, COALESCE(sum(final_price),0) AS spend, COALESCE(sum(public_price - final_price),0) AS saved
         FROM fly4all_bookings WHERE agency_id = $1 AND status <> 'cancelled' AND created_at >= date_trunc('month', now())`,
      [agencyId],
    );
    return { bookings: Number(rows[0].n), spend: Math.round(Number(rows[0].spend)), saved: Math.round(Number(rows[0].saved)) };
  },
};

const city = (code: string) => airports.find((a) => a.code === code);

/** Map a booking to the shape the customer, agency and admin dashboards render. */
export function toClientBooking(b: BookingRecord): Booking {
  const o = b.offer;
  const f = city(o.from), t = city(o.to);
  const arrow = o.inbound ? '⇄' : '→';
  const fl = o.flightNumbers.length ? ` · ${o.flightNumbers.join(', ')}` : '';
  return {
    ref: b.reference,
    kind: 'flight',
    userId: b.userId ?? undefined,
    agencyId: b.agencyId ?? undefined,
    status: b.status,
    total: b.finalPrice,
    publicTotal: b.publicPrice,
    summary: {
      titleEn: `${f?.cityEn ?? o.from} ${arrow} ${t?.cityEn ?? o.to}`,
      titleAr: `${f?.cityAr ?? o.from} ${arrow} ${t?.cityAr ?? o.to}`,
      subtitleEn: `${o.airline ?? 'Flight'}${fl}`,
      subtitleAr: `${o.airline ?? 'رحلة'}${fl}`,
      date: o.departDate,
    },
    passengers: b.passengers.map((p) => ({ type: p.type, firstName: p.firstName, lastName: p.lastName, dob: p.dob, passport: p.passport })),
    contact: { email: b.contact.email, phone: b.contact.phone },
    payment: b.payment,
    createdAt: b.createdAt,
  };
}
