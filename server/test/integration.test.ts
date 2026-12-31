/**
 * End-to-end tests against a REAL Postgres and a fake Shati provider + fake email webhook.
 *   TEST_DATABASE_URL=postgres://user:pass@localhost:5432/rihla_test npm test
 * Skipped automatically when TEST_DATABASE_URL is not set.
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

const DB = process.env.TEST_DATABASE_URL;
const ymd = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
const D1 = ymd(30), D2 = ymd(37);

// ---------- fake Shati ----------
const provider = {
  prices: { A: 120, B: 150, C: 90 } as Record<string, number>,
  down: false,
  searches: 0,
  reserveCurrency: '' as string,
  orderStatus: 'pending',
  preReserveTotal: null as number | null,
  reserveStatus: 'booked',
};
// ---------- fake SafarAra (shapes from its OpenAPI file) ----------
const saf = { waits: 0, bookKeys: [] as string[], bodies: [] as any[], status: 'BOOKING', down: false, currency: 'USD', lookups: [] as string[] };
const safPolled = new Map<string, number>();
const safRequests = new Map<string, { total: number; booked: boolean }>();
const safInventory = (id: string, origin: string, destination: string, date: string, total: number, brand?: string) => ({
  inventoryId: id, cabinClass: 'ECONOMY', price: { currency: saf.currency, total },
  routes: [{ fare: brand ? { brandedFare: brand } : undefined, segments: [{
    flightNumber: '900', departureTime: `${date}T09:00:00`, arrivalTime: `${date}T11:00:00`, durationMinutes: 120,
    marketingAirlineCode: 'W5', operatingAirlineCode: 'W5', originAirportCode: origin, destinationAirportCode: destination,
    baggage: [{ passengerTypeCode: 'ADT', amount: 20, unit: 'KG' }], availableSeats: 9,
  }] }],
});
const safInventories = new Map<string, ReturnType<typeof safInventory>>();
async function safHandler(req: http.IncomingMessage, res: http.ServerResponse) {
  res.setHeader('content-type', 'application/json');
  const reply = (data: unknown) => res.end(JSON.stringify({ ok: true, data }));
  const error = (status: number, code: string) => { res.statusCode = status; res.end(JSON.stringify({ ok: false, code, message: code })); };
  const raw = await readBody(req);
  const body = raw ? JSON.parse(raw) : {};
  const path = req.url!;
  if (req.headers['x-api-key'] !== 'saf-key') return error(401, 'UNAUTHORIZED');
  if (saf.down) return error(500, 'INTERNAL');
  if (path === '/flights/search') {
    if (body.destination[0] !== 'MHD') return reply([]);
    if (saf.waits++ % 2 === 0) return reply({ wait: [200] });
    const inv = safInventory(`inv-${saf.waits}`, body.origin[0], body.destination[0], body.departureDate[0], 200 * body.adults);
    safInventories.set(inv.inventoryId, inv);
    return reply([inv]);
  }
  if (path.endsWith('/upselling')) {
    const base = safInventories.get(path.split('/')[3])!;
    const up = { ...base, inventoryId: `${base.inventoryId}-flex`, price: { currency: 'USD', total: base.price.total + 50 } };
    safInventories.set(up.inventoryId, up);
    return reply([up]);
  }
  if (path.endsWith('/cancellations/rules')) return reply([{ title: 'Before departure', penalties: [{ passengerTypeCode: 'ADT', type: 'PERCENTAGE', value: 40 }] }]);
  if (path.startsWith('/flights/inventories/')) return reply(safInventories.get(path.split('/')[3]));
  if (path === '/flights/requests') {
    saf.bodies.push(body);
    const id = `fr_${safRequests.size + 1}`;
    safRequests.set(id, { total: safInventories.get(body.inventoryId)!.price.total, booked: false });
    return reply({ id });
  }
  if (path.startsWith('/flights/requests/')) {
    const id = path.split('/')[3];
    saf.lookups.push(id);
    const r = safRequests.get(id);
    if (!r) return error(404, 'NOT_FOUND');
    if (path.endsWith('/book')) {
      saf.bookKeys.push(String(req.headers['idempotency-key'] ?? ''));
      r.booked = true;
      return reply({ id, status: 'BOOKING', currency: 'USD', totalFareAmount: String(r.total) });
    }
    const polls = (safPolled.get(id) ?? 0) + 1;
    safPolled.set(id, polls);
    const status = r.booked ? saf.status : polls > 1 ? 'PRE_BOOK' : 'INITIAL';
    return reply({ id, status, currency: 'USD', totalFareAmount: String(r.total), ...(status === 'BOOK_SUCCESS' ? { pnr: 'SAFPNR', flightRequestPassengers: [{ ticket: 'T-77' }] } : {}) });
  }
  if (path === '/wallets/b2b') return reply({ currency: 'IRR', cashBalance: '1250000.00' });
  error(404, 'NOT_FOUND');
}
const offersById = new Map<string, number>();
const orders = new Map<string, { total: number; expired: boolean }>();
const liveOrders = () => [...orders.values()].filter((o) => !o.expired).length;

function providerOffers(body: any) {
  const d = body.directions[0];
  const { adult, child, infant } = body.passengers;
  const n = ++provider.searches;
  const make = (code: string, dep: string, price: number) => {
    const id = `${code}-${n}`;
    const total = price * (adult + child) + 10 * infant;
    offersById.set(id, total);
    return {
      offer_id: id,
      prices: { adult_total: String(price), total: total.toFixed(2), currency_code: 'USD' },
      directions: [{ type: 'outbound', segments: [{
        departure_date_time: `${d.date}T${dep}:00`, arrival_date_time: `${d.date}T${String(Number(dep.slice(0, 2)) + 3).padStart(2, '0')}:00:00`,
        flight_duration: 180, flight_number: `${code}2`, baggage: '30KG', remaining_seats: 40, cabin_type: 'economy',
        airline: { name: `Air ${code}` }, origin_airport: { iata_code: d.origin }, destination_airport: { iata_code: d.destination },
      }] }],
    };
  };
  if (d.origin === 'BGW' && d.destination === 'IST') return [make('A', '08:00', provider.prices.A), make('B', '10:00', provider.prices.B)];
  if (d.origin === 'IST' && d.destination === 'BGW') return [make('C', '14:00', provider.prices.C)];
  return [];
}

function startServer(handler: http.RequestListener): Promise<{ server: http.Server; url: string }> {
  return new Promise((resolve) => {
    const server = http.createServer(handler).listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` }));
  });
}
const readBody = (req: http.IncomingMessage) => new Promise<string>((r) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => r(b)); });

// ---------- fake email webhook ----------
const webhook = { received: [] as any[], fail: false };

// ---------- tiny cookie-aware client ----------
class Client {
  cookie = '';
  constructor(private base: string) {}
  async req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const r = await fetch(this.base + path, {
      method,
      headers: { 'content-type': 'application/json', origin: 'http://localhost:5173', ...(this.cookie ? { cookie: this.cookie } : {}), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const sc = r.headers.getSetCookie();
    if (sc.length) this.cookie = sc.map((c) => c.split(';')[0]).join('; ');
    const text = await r.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: r.status, json, text };
  }
  get = (p: string) => this.req('GET', p);
  post = (p: string, b?: unknown, h?: Record<string, string>) => this.req('POST', p, b ?? {}, h);
  put = (p: string, b: unknown) => this.req('PUT', p, b);
  patch = (p: string, b: unknown) => this.req('PATCH', p, b);
}

const passenger = (over: Record<string, unknown> = {}) => ({
  type: 'adult', title: 'MR', firstName: 'Ali', lastName: 'Hassan', dob: '1990-05-01', passport: 'A1234567', passportExpiry: '2035-01-01', nationality: 'Iraqi', ...over,
});
const contact = { name: 'Ali Hassan', email: 'Ali@Example.com', phone: '+964 770 123 4567' };

describe('Rihla API (integration)', { skip: !DB }, () => {
  let base = '';
  let closeApp: () => Promise<void>;
  let safSrv: http.Server;
  let providerSrv: http.Server, hookSrv: http.Server, appSrv: http.Server;
  let pool: import('pg').Pool;
  let svc: typeof import('../src/lib/bookingService');
  const admin = () => new Client(base);
  let adminC: Client;

  before(async () => {
    const p = await startServer(async (req, res) => {
      res.setHeader('content-type', 'application/json');
      const reply = (data: unknown, code = '200', meta?: unknown) => res.end(JSON.stringify({ code, message: 'x', data, meta }));
      if (provider.down) { res.statusCode = 500; return reply(null, '500'); }
      const path = req.url!;
      const body = JSON.parse((await readBody(req)) || '{}');
      if (path.endsWith('/flight/search')) return reply(providerOffers(body));
      if (path.endsWith('/flight/pre-reserve')) {
        const id = `ord-${orders.size + 1}`;
        const total = provider.preReserveTotal ?? Number(body.total_price);
        orders.set(id, { total, expired: false });
        return reply({ id, status: 'pending', total_price: total.toFixed(2) });
      }
      if (path.endsWith('/flight/reserve')) return reply({ id: body.order_id, status: provider.reserveStatus, total_price: body.total_price });
      const m = /orders\/([^/]+)(\/expire)?$/.exec(path);
      if (m) {
        const o = orders.get(m[1])!;
        if (m[2]) { o.expired = true; return reply({}); }
        return reply({ id: m[1], status: provider.orderStatus, directions: [{ pnr: 'PNR123', tickets: [{ e_ticket_number: '999-0001' }] }] });
      }
      res.statusCode = 404; reply(null, '404');
    });
    providerSrv = p.server;
    const sf = await startServer(safHandler);
    safSrv = sf.server;
    const h = await startServer(async (req, res) => {
      const body = JSON.parse((await readBody(req)) || '{}');
      if (webhook.fail) { res.statusCode = 500; return res.end('nope'); }
      webhook.received.push({ ...body, _secret: req.headers['x-rihla-secret'] });
      res.end('{}');
    });
    hookSrv = h.server;

    Object.assign(process.env, {
      DATABASE_URL: DB, DATABASE_URL_API: DB, NODE_ENV: 'test', SHATI_API_BASE_URL: p.url, SHATI_API_KEY: 'test-key', SHATI_SEARCH_GAP_MS: '0', SEARCH_WAIT_MS: '15000',
      SAFARARA_API_BASE_URL: sf.url, SAFARARA_API_KEY: 'saf-key', SAFARARA_POLL_MS: '20', SAFARARA_BOOK_WAIT_MS: '100', BOOK_WITHOUT_PAYMENT: 'true',
      N8N_BOOKING_WEBHOOK_URL: h.url, N8N_WEBHOOK_SECRET: 's3cret', ADMIN_NOTIFY_EMAIL: 'ops@example.com',
      RATE_LIMIT_MULTIPLIER: '100', ADMIN_EMAIL: 'admin@rihla.test', ADMIN_PASSWORD: 'Sup3r-Secret-Pass',
    });
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: DB });
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');

    const { runMigrations } = await import('../src/db/migrate');
    await runMigrations();
    await runMigrations(); // idempotent
    svc = await import('../src/lib/bookingService');
    const { createApp } = await import('../src/index');
    const a = await startServer(createApp());
    appSrv = a.server; base = a.url;
    adminC = admin();
    const login = await adminC.post('/api/auth/login', { email: 'admin@rihla.test', password: 'Sup3r-Secret-Pass' });
    assert.equal(login.status, 200);
  });

  after(async () => {
    for (const s of [appSrv, providerSrv, hookSrv, safSrv]) s?.close();
    await pool?.end();
    const { pool: appPool } = await import('../src/db/users');
    await appPool?.end();
  });

  test('migrations are idempotent and the bootstrap admin exists', async () => {
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM users WHERE role = 'admin'");
    assert.equal(rows[0].n, 1);
    const m = await pool.query('SELECT count(*)::int AS n FROM schema_migrations');
    assert.ok(m.rows[0].n >= 3);
  });

  test('search hides the base fare and applies the admin raise instantly', async () => {
    assert.equal((await adminC.put('/api/admin/pricing', { flightsAdjustPct: 10, hotelsAdjustPct: 0, usdToIqd: 1450 })).status, 200);
    const c = new Client(base);
    const r = await c.get(`/api/flights?from=BGW&to=IST&date=${D1}`);
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.offers.map((o: any) => o.price), [132, 165]);
    assert.equal(r.json.offers[0].baggage, '30KG');
    assert.equal(r.json.offers[0].segments[0].flightNumber, 'A2');
    assert.ok(!/basePrice|base_price|markup/i.test(r.text), 'no wholesale data in the public response');

    await adminC.put('/api/admin/pricing', { flightsAdjustPct: 20, hotelsAdjustPct: 0, usdToIqd: 1450 });
    const again = await c.get(`/api/flights?from=BGW&to=IST&date=${D1}`);
    assert.deepEqual(again.json.offers.map((o: any) => o.price), [144, 180]);
    assert.equal(provider.searches, 1, 'second request served from cache');
  });

  test('settings expose the IQD rate', async () => {
    const r = await new Client(base).get('/api/meta/settings');
    assert.equal(r.json.usdToIqd, 1450);
  });

  test('a newer search never pulls an offer out from under a checkout', async () => {
    const c = new Client(base);
    const old = (await c.get(`/api/flights?from=BGW&to=IST&date=${D1}`)).json.offers[0];
    const next = await adminC.get(`/api/flights?from=BGW&to=IST&date=${D1}&refresh=1`);
    assert.equal(next.json.count, 2);
    assert.notEqual(next.json.offers[0].id, old.id);
    assert.equal((await c.post('/api/flights/quote', { offerId: old.id, adults: 1 })).status, 200);
    assert.equal((await c.get(`/api/flights?from=BGW&to=IST&date=${D1}&refresh=1`)).status, 403);
  });

  test('a provider outage is reported, not invented around', async () => {
    provider.down = true; saf.down = true;
    const r = await new Client(base).get(`/api/flights?from=BGW&to=DXB&date=${D1}`);
    provider.down = false; saf.down = false;
    assert.equal(r.status, 502);
  });

  test('input validation on search', async () => {
    const c = new Client(base);
    assert.equal((await c.get('/api/flights/flights?from=BGW&to=BGW&date=' + D1)).status, 400);
    assert.equal((await c.get('/api/flights/flights?from=BGW&to=ZZZ&date=' + D1)).json.code, 'UNKNOWN_AIRPORT');
    assert.equal((await c.get('/api/flights/flights?from=BGW&to=IST&date=2020-01-01')).status, 400);
    assert.equal((await c.get(`/api/flights?from=BGW&to=IST&date=${ymd(-1)}`)).json.code, 'BAD_DATE');
  });

  let offers: any[] = [];
  const searchFor = async (c: Client, extra = '', route = `from=BGW&to=IST&date=${D1}`) =>
    (await c.get(`/api/flights?${route}&refresh=0${extra}`)).json.offers as any[];

  test('groups are searched and priced with their exact passenger mix', async () => {
    const c = new Client(base);
    const fam = await searchFor(c, '&adults=2&children=1&infants=1');
    assert.equal(fam[0].price, 444); // (3 x 120 + 10) x 1.2
    const q = await c.post('/api/flights/quote', { offerId: fam[0].id, adults: 2, children: 1, infants: 1 });
    assert.equal(q.json.total, 444);
    const wrong = await c.post('/api/flights/quote', { offerId: fam[0].id, adults: 1 });
    assert.equal(wrong.json.code, 'PAX_MISMATCH');
    offers = await searchFor(c, '&adults=2');
  });

  const bookBody = (offerId: string, total: number, extra: Record<string, unknown> = {}) => ({
    offerId, expectedTotal: total, passengers: [passenger(), passenger({ firstName: 'Sara', title: 'MRS', passport: 'B7654321' })], contact, payment: 'office', ...extra,
  });

  test('booking refuses a price the customer did not see', async () => {
    const r = await new Client(base).post('/api/flights/book', bookBody(offers[0].id, 100));
    assert.equal(r.status, 409);
    assert.equal(r.json.code, 'PRICE_CHANGED');
    assert.equal(r.json.newTotal, 288);
  });

  let ref = '';
  test('booking succeeds, stores a snapshot and emails the admin the wholesale details', async () => {
    webhook.received.length = 0;
    const r = await new Client(base).post('/api/flights/book', bookBody(offers[0].id, 288, { idempotencyKey: 'idem-key-0123456789' }));
    assert.equal(r.status, 201, r.text);
    ref = r.json.ref;
    assert.match(ref, /^RHL-[A-Z0-9]{8}$/);
    assert.equal(r.json.total, 288);
    assert.equal(r.json.status, 'confirmed');
    assert.ok(!/basePrice|base_price|markup/i.test(r.text), 'customer response has no wholesale data');
    assert.equal(r.json.passengers[0].passport, '•••••567');

    await new Promise((res) => setTimeout(res, 300)); // email is sent right after the response
    const mail = webhook.received.find((m) => m.reference === ref);
    assert.ok(mail, 'webhook called');
    assert.equal(mail._secret, 's3cret');
    assert.equal(mail.adminNotifyEmail, 'ops@example.com');
    assert.equal(mail.pricing.basePrice, 240);
    assert.equal(mail.pricing.markupPercent, 20);
    assert.equal(mail.pricing.finalPrice, 288);
    assert.match(mail.htmlAdmin, /booked online/i);
    const row = await pool.query('SELECT admin_email_sent_at, contact_email FROM fly4all_bookings WHERE reference = $1', [ref]);
    assert.ok(row.rows[0].admin_email_sent_at);
    assert.equal(row.rows[0].contact_email, 'ali@example.com');
  });

  test('the same idempotency key does not create a second booking', async () => {
    const before = webhook.received.length;
    const r = await new Client(base).post('/api/flights/book', bookBody(offers[0].id, 288, { idempotencyKey: 'idem-key-0123456789' }));
    assert.equal(r.status, 200);
    assert.equal(r.json.duplicate, true);
    assert.equal(r.json.ref, ref);
    assert.equal(webhook.received.length, before);
  });

  test('lookup needs the booking email; the admin sees wholesale numbers', async () => {
    const c = new Client(base);
    assert.equal((await c.get(`/api/flights/bookings/${ref}`)).status, 404);
    assert.equal((await c.get(`/api/flights/bookings/${ref}?email=other@example.com`)).status, 404);
    const ok = await c.get(`/api/flights/bookings/${ref}?email=ALI@example.com`);
    assert.equal(ok.status, 200);
    assert.ok(!/basePrice|markup/i.test(ok.text));
    const list = await adminC.get('/api/flights/bookings');
    const row = list.json.bookings.find((b: any) => b.ref === ref);
    assert.equal(row.basePrice, 240);
    assert.equal(row.markupPercent, 20);
  });

  test('if the email channel is down the booking is kept and can be re-sent', async () => {
    webhook.fail = true;
    const r = await new Client(base).post('/api/flights/book', bookBody(offers[1].id, 360, { idempotencyKey: 'idem-key-down-000001' }));
    assert.equal(r.status, 201, r.text);
    await new Promise((res) => setTimeout(res, 400)); // the email attempt happens right after the response
    webhook.fail = false;
    const st = await adminC.get('/api/flights/status');
    assert.ok(st.json.unsentBookingEmails >= 1);
    const resend = await adminC.post(`/api/flights/bookings/${r.json.ref}/resend-email`);
    assert.equal(resend.json.sent, true);
    assert.equal((await adminC.get('/api/flights/status')).json.unsentBookingEmails, 0);
  });

  test('an expired offer cannot be booked', async () => {
    const c = new Client(base);
    const list = await searchFor(c, '&adults=2', `from=BGW&to=IST&date=${D2}`);
    await pool.query("UPDATE fly4all_offers SET expires_at = now() - interval '1 second' WHERE id = $1", [list[0].id]);
    const r = await c.post('/api/flights/book', bookBody(list[0].id, 288));
    assert.equal(r.json.code, 'OFFER_EXPIRED');
  });

  test('a price change at Shati is confirmed by the customer and leaves no open order', async () => {
    const c = new Client(base);
    const list = await searchFor(c, '&adults=2', `from=BGW&to=IST&date=${ymd(45)}`);
    const before = liveOrders();
    provider.preReserveTotal = 300;
    const r = await c.post('/api/flights/book', bookBody(list[0].id, 288));
    provider.preReserveTotal = null;
    assert.equal(r.json.code, 'PRICE_CHANGED');
    assert.equal(r.json.newTotal, 360);
    assert.equal(liveOrders(), before);
    assert.equal((await c.post('/api/flights/book', bookBody(list[0].id, 360))).status, 201);
  });

  test('a double submit creates one booking and one Shati order', async () => {
    const before = liveOrders();
    const body = bookBody(offers[0].id, 288, { idempotencyKey: 'double-click-000001' });
    const [a, b] = await Promise.all([new Client(base).post('/api/flights/book', body), new Client(base).post('/api/flights/book', body)]);
    assert.equal(a.json.ref, b.json.ref);
    assert.equal(liveOrders(), before + 1);
  });

  test('round trips are priced per leg and booked together', async () => {
    const c = new Client(base);
    const back = await searchFor(c, '', `from=IST&to=BGW&date=${D2}`);
    const out = await searchFor(c);
    const q = await c.post('/api/flights/quote', { offerId: out[0].id, returnOfferId: back[0].id, adults: 1 });
    assert.equal(q.json.total, 144 + 108);
    const r = await c.post('/api/flights/book', { ...bookBody(out[0].id, 252), returnOfferId: back[0].id, passengers: [passenger()] });
    assert.equal(r.status, 201, r.text);
    assert.equal(r.json.inbound.from, 'IST');
    const wrong = await c.post('/api/flights/book', { ...bookBody(out[0].id, 252), returnOfferId: out[1].id, passengers: [passenger()] });
    assert.equal(wrong.json.code, 'BAD_TRIP');
  });

  test('passenger data problems are rejected before any money moves', async () => {
    const c = new Client(base);
    const bad = await c.post('/api/flights/book', bookBody(offers[0].id, 288, { passengers: [passenger({ firstName: 'علي' })] }));
    assert.equal(bad.status, 400);
    const expired = await c.post('/api/flights/book', bookBody(offers[0].id, 288, { passengers: [passenger({ passportExpiry: ymd(60) })] }));
    assert.equal(expired.json.code, 'PASSPORT_EXPIRY');
  });

  let agencyC: Client;
  let agencyId = '';
  test('agency: discount rate, wallet top-up needs admin approval, wallet booking and refund', async () => {
    const created = await adminC.post('/api/admin/agencies', {
      name: 'Test Travel', licenseNo: 'LIC-1', city: 'Baghdad', phone: '+9647701234567', ownerName: 'Owner', ownerEmail: 'agency@example.com', discountPct: 10,
    });
    assert.equal(created.status, 201, created.text);
    agencyId = created.json.agency.id;
    agencyC = new Client(base);
    const login = await agencyC.post('/api/auth/login', { email: 'agency@example.com', password: created.json.tempPassword });
    assert.equal(login.status, 200);

    // Fares show the agency price
    const f = await agencyC.get(`/api/flights?from=BGW&to=IST&date=${D1}&adults=2`);
    assert.equal(f.json.agencyRate, true);
    assert.equal(f.json.offers[0].price, 259.2);
    assert.equal(f.json.offers[0].publicPrice, 288);

    // Self-service top-up must NOT credit the wallet
    const t = await agencyC.post('/api/agency/wallet/topup', { amount: 500, method: 'bank', reference: 'TX-1' });
    assert.equal(t.status, 201);
    assert.equal((await agencyC.get('/api/agency/wallet')).json.balance, 0);
    const reserved = liveOrders();
    const insufficient = await agencyC.post('/api/flights/book', bookBody(f.json.offers[0].id, 259.2, { payment: 'wallet' }));
    assert.equal(insufficient.json.code, 'INSUFFICIENT_BALANCE');
    assert.equal(liveOrders(), reserved, 'no order left at Shati');

    // Admin approves -> credited once
    const pending = (await adminC.get('/api/admin/topups?status=pending')).json;
    assert.equal(pending.length, 1);
    assert.equal((await adminC.post(`/api/admin/topups/${pending[0].id}/approve`)).status, 200);
    assert.equal((await adminC.post(`/api/admin/topups/${pending[0].id}/approve`)).status, 409);
    assert.equal((await agencyC.get('/api/agency/wallet')).json.balance, 500);

    // Book from the wallet at the agency price
    const b = await agencyC.post('/api/flights/book', bookBody(f.json.offers[0].id, 259.2, { payment: 'wallet', idempotencyKey: 'agency-idem-00000001' }));
    assert.equal(b.status, 201, b.text);
    assert.equal(b.json.total, 259.2);
    assert.equal((await agencyC.get('/api/agency/wallet')).json.balance, 240.8);
    const mine = await agencyC.get('/api/bookings');
    assert.equal(mine.json.length, 1);
    assert.equal(mine.json[0].publicTotal, 288);

    // A reserved seat cannot be cancelled by the customer: no automatic refund of money already spent.
    assert.equal((await agencyC.post(`/api/bookings/${b.json.ref}/cancel`)).json.code, 'CONTACT_SUPPORT');
    assert.equal((await agencyC.get('/api/agency/wallet')).json.balance, 240.8);
    // The admin cancels, and the wallet is refunded exactly once.
    assert.equal((await adminC.patch(`/api/flights/bookings/${b.json.ref}/status`, { status: 'cancelled' })).status, 200);
    assert.equal((await adminC.patch(`/api/flights/bookings/${b.json.ref}/status`, { status: 'cancelled' })).status, 200);
    assert.equal((await agencyC.get('/api/agency/wallet')).json.balance, 500);
    assert.equal((await adminC.patch(`/api/flights/bookings/${b.json.ref}/status`, { status: 'ticketed' })).json.code, 'BOOKING_CANCELLED');
    const tx = (await agencyC.get('/api/agency/wallet')).json.transactions.map((x: any) => x.type).sort();
    assert.deepEqual(tx, ['booking', 'refund', 'topup']);
  });

  test('wallet payment is refused for non-agencies', async () => {
    const r = await new Client(base).post('/api/flights/book', bookBody(offers[0].id, 288, { payment: 'wallet' }));
    assert.equal(r.status, 403);
  });

  test('registered customers see only their own bookings', async () => {
    const a = new Client(base), b = new Client(base);
    assert.equal((await a.post('/api/auth/register', { name: 'Cust A', email: 'a@example.com', password: 'password-a-1' })).status, 201);
    assert.equal((await b.post('/api/auth/register', { name: 'Cust B', email: 'b@example.com', password: 'password-b-1' })).status, 201);
    const r = await a.post('/api/flights/book', bookBody(offers[0].id, 288));
    assert.equal(r.status, 201, r.text);
    assert.equal((await a.get('/api/bookings')).json.length, 1);
    assert.equal((await b.get('/api/bookings')).json.length, 0);
    assert.equal((await b.post(`/api/bookings/${r.json.ref}/cancel`)).status, 404);
    assert.equal((await a.get(`/api/flights/bookings/${r.json.ref}`)).status, 200, 'owner needs no email');
  });

  test('customers cannot cancel a ticketed booking; admin can', async () => {
    const a = new Client(base);
    await a.post('/api/auth/login', { email: 'a@example.com', password: 'password-a-1' });
    const mine = (await a.get('/api/bookings')).json[0];
    await adminC.patch(`/api/flights/bookings/${mine.ref}/status`, { status: 'ticketed' });
    const r = await a.post(`/api/bookings/${mine.ref}/cancel`);
    assert.equal(r.status, 409);
    assert.equal(r.json.code, 'CONTACT_SUPPORT');
    assert.equal((await adminC.patch(`/api/flights/bookings/${mine.ref}/status`, { status: 'cancelled' })).status, 200);
  });

  test('access control and origin allowlist', async () => {
    const anon = new Client(base);
    assert.equal((await anon.get('/api/admin/overview')).status, 401);
    const cust = new Client(base);
    await cust.post('/api/auth/login', { email: 'a@example.com', password: 'password-a-1' });
    assert.equal((await cust.get('/api/admin/overview')).status, 403);
    assert.equal((await cust.get('/api/agency/overview')).status, 403);
    assert.equal((await cust.get('/api/flights/bookings')).status, 403);
    const evil = await fetch(base + '/api/auth/me', { headers: { origin: 'https://evil.example' } });
    assert.equal(evil.status, 403);
    const wrong = await new Client(base).post('/api/auth/login', { email: 'a@example.com', password: 'nope-nope-nope' });
    assert.equal(wrong.status, 401);
  });

  test('admin overview and agency dashboards read the real bookings', async () => {
    const ov = await adminC.get('/api/admin/overview');
    assert.equal(ov.json.totals.bookings, 5, 'cancelled bookings are not counted');
    assert.ok(ov.json.totals.revenue > 0);
    assert.equal(ov.json.totals.unsentEmails, 0);
    const ag = await agencyC.get('/api/agency/overview');
    assert.equal(ag.json.stats.bookingsThisMonth, 0, 'cancelled booking is not counted');
  });

  test('service requests are stored in Postgres and the admin is notified', async () => {
    webhook.received.length = 0;
    const r = await new Client(base).post('/api/requests', { service: 'visa', name: 'Omar', phone: '+9647701112222', details: 'Schengen <b>visa</b>' });
    assert.equal(r.status, 201);
    assert.equal((await adminC.get('/api/admin/requests')).json.length, 1);
    await new Promise((res) => setTimeout(res, 200));
    assert.ok(webhook.received.some((m) => m.type === 'rihla.admin.notice' && m.htmlAdmin.includes('&lt;b&gt;visa&lt;/b&gt;')), 'user text is escaped');
  });

  test('Shati ticketing reaches the customer with PNR and e-ticket', async () => {
    webhook.received.length = 0;
    provider.orderStatus = 'confirmed';
    assert.ok(await svc.pollOrders({ force: true }) >= 1);
    const r = await new Client(base).get(`/api/flights/bookings/${ref}?email=ali@example.com`);
    assert.equal(r.json.status, 'ticketed');
    assert.deepEqual(r.json.pnrs, ['PNR123']);
    assert.deepEqual(r.json.etickets, ['999-0001']);
    assert.ok(webhook.received.some((m) => m.type === 'rihla.ticket.issued'));
  });

  const iraqi = () => passenger();
  const safSearch = async (day: number) => (await new Client(base).get(`/api/flights?from=BGW&to=MHD&date=${ymd(day)}`)).json.offers[0];

  test('SafarAra: polled search, fare options and rules', async () => {
    const o = await safSearch(50);
    assert.equal(o.price, 240);
    assert.equal(o.requiresNationalId, true);
    assert.ok(!('provider' in o), 'the supplier is not named to customers');
    const c = new Client(base);
    const rules = await c.get(`/api/flights/offers/${o.id}/rules`);
    assert.equal(rules.json.rules[0].penalties[0].value, 40);
    const fares = await c.get(`/api/flights/offers/${o.id}/fares`);
    assert.equal(fares.json.offers[0].price, 300);
    assert.equal((await c.post('/api/flights/quote', { offerId: fares.json.offers[0].id, adults: 1 })).json.total, 300);
  });

  test('SafarAra: prebook, book with an idempotency key, then PNR arrives by polling', async () => {
    const o = await safSearch(51);
    const iranian = passenger({ nationality: 'IR' });
    const missing = await new Client(base).post('/api/flights/book', bookBody(o.id, 240, { passengers: [iranian] }));
    assert.equal(missing.json.code, 'NATIONAL_ID_REQUIRED');
    const r = await new Client(base).post('/api/flights/book', bookBody(o.id, 240, { passengers: [{ ...iranian, nationalId: '0012345678' }] }));
    assert.equal(r.status, 201, r.text);
    assert.equal(saf.bodies.at(-1).passengers[0].nationalId, '0012345678');
    assert.equal(saf.bodies.at(-1).contactPhoneNumber, '+9647701234567');
    assert.match(saf.bookKeys.at(-1)!, /^book-fr_/);
    saf.status = 'BOOK_SUCCESS';
    await svc.pollOrders({ force: true });
    saf.status = 'BOOKING';
    const after = await new Client(base).get(`/api/flights/bookings/${r.json.ref}?email=ali@example.com`);
    assert.equal(after.json.status, 'ticketed');
    assert.deepEqual(after.json.pnrs, ['SAFPNR']);
    assert.deepEqual(after.json.etickets, ['T-77']);
  });

  test('a round trip across providers that half fails is kept and flagged', async () => {
    const c = new Client(base);
    const out = await safSearch(52);
    const back = (await searchFor(c, '', `from=IST&to=BGW&date=${ymd(58)}`))[0];
    // Make the Shati return leave from MHD so the two legs form one trip.
    await pool.query("UPDATE fly4all_offers SET from_iata = 'MHD' WHERE id = $1", [back.id]);
    saf.status = 'BOOKING';
    provider.reserveStatus = 'failed_provider';
    webhook.received.length = 0;
    const r = await c.post('/api/flights/book', { ...bookBody(out.id, 240 + back.price, { passengers: [iraqi()] }), returnOfferId: back.id });
    provider.reserveStatus = 'booked';
    assert.equal(r.status, 201, r.text);
    assert.equal(r.json.needsAttention, true);
    await new Promise((res) => setTimeout(res, 200));
    assert.ok(webhook.received.some((m) => String(m.subjectAdmin).includes('only partly booked')));
  });

  test('public visitors cannot spend the provider wallet unless the owner allows it', async () => {
    const o = await safSearch(53);
    process.env.BOOK_WITHOUT_PAYMENT = 'false';
    const before = safRequests.size;
    const r = await new Client(base).post('/api/flights/book', bookBody(o.id, 240, { passengers: [iraqi()] }));
    process.env.BOOK_WITHOUT_PAYMENT = 'true';
    assert.equal(r.json.code, 'PAYMENT_REQUIRED');
    assert.equal(safRequests.size, before);
  });

  test('admin sees both wallets and a missing currency rate hides offers until set', async () => {
    const w = await adminC.get('/api/flights/wallets');
    assert.deepEqual(w.json.wallets.map((x: any) => x.provider).sort(), ['safarara', 'shati']);
    saf.currency = 'IRR';
    assert.equal(await safSearch(54), undefined);
    await adminC.put('/api/admin/pricing', { flightsAdjustPct: 20, hotelsAdjustPct: 0, usdToIqd: 1450, fxRates: { IRR: 2, OMR: 0.3845 } });
    assert.equal((await safSearch(57)).price, 120);
    saf.currency = 'USD';
  });

  test('home page shows the cheapest valid one-adult fare with the raise applied', async () => {
    await searchFor(new Client(base), '', `from=BGW&to=IST&date=${ymd(20)}`);
    const r = await new Client(base).get('/api/content/home');
    assert.equal(r.json.destinations.find((d: any) => d.code === 'IST').from, 144);
    assert.ok(r.json.destinations.some((d: any) => d.code === 'DXB' && d.from === null));
  });

  test('an order the provider does not know is not requested forever', async () => {
    const o = await safSearch(59);
    const made = await new Client(base).post('/api/flights/book', bookBody(o.id, 120 * 2, { passengers: [passenger()] }));
    const price = made.status === 201 ? made : await new Client(base).post('/api/flights/book', bookBody(o.id, made.json.newTotal, { passengers: [passenger()] }));
    assert.equal(price.status, 201, price.text);
    await pool.query("UPDATE fly4all_bookings SET shati_order_ids = '{ghost-order}' WHERE reference = $1", [price.json.ref]);
    const hits = () => saf.lookups.filter((x) => x === 'ghost-order').length;
    await svc.pollOrders({ force: true });
    await svc.pollOrders(); // inside the back-off window
    assert.equal(hits(), 1);
    for (let i = 0; i < 5; i++) await svc.pollOrders({ force: true });
    assert.equal(hits(), 3);
  });

  test('health endpoints', async () => {
    assert.equal((await fetch(base + '/health')).status, 200);
    const h = await new Client(base).get('/api/health');
    assert.equal(h.json.db, true);
    assert.deepEqual(h.json.providers.sort(), ["safarara", "shati"]);
  });
});
