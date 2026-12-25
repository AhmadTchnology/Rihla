/**
 * End-to-end tests against a REAL Postgres and a fake Fly4all provider + fake email webhook.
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

// ---------- fake Fly4all (tourscope) provider ----------
const provider = {
  prices: { A: 120, B: 150, C: 90 } as Record<string, number>,
  mode: 'normal' as 'normal' | 'empty-incomplete' | 'down',
  searches: 0,
};
const searches = new Map<string, { origin: string; destination: string; date: string }>();

function flight(code: string, o: string, d: string, date: string, dep: string, price: number, stops: number, via?: string, currency = 'USD') {
  return {
    id: `prov-${Math.random().toString(36).slice(2)}`, // different on every search, like the real provider
    pricing: { totalPrice: price, currency: { code: currency }, adult: { total: price, count: 1 } },
    legs: [{
      origin: { code: o }, destination: { code: d }, departure: `${date}T${dep}:00`, arrival: `${date}T${String(Number(dep.slice(0, 2)) + 3).padStart(2, '0')}:00`,
      duration: 180, stops, airline: { name: `Air ${code}`, logos: { circle: `https://cdn.example/${code}.png` } },
      segments: [
        ...(via ? [{ flightNumber: `${code}1`, airline: { name: `Air ${code}` }, destination: { code: via } }] : []),
        { flightNumber: `${code}2`, airline: { name: `Air ${code}` }, destination: { code: d } },
      ],
    }],
  };
}

function providerFlights(s: { origin: string; destination: string; date: string }) {
  if (s.origin === 'BGW' && s.destination === 'IST') {
    return [
      flight('A', 'BGW', 'IST', s.date, '08:00', provider.prices.A, 0),
      flight('B', 'BGW', 'IST', s.date, '10:00', provider.prices.B, 1, 'AMM'),
      flight('A', 'BGW', 'IST', s.date, '08:00', provider.prices.A + 50, 0), // same itinerary, dearer fare
      flight('E', 'BGW', 'IST', s.date, '12:00', 99, 0, undefined, 'EUR'),    // wrong currency: must be ignored
    ];
  }
  if (s.origin === 'IST' && s.destination === 'BGW') return [flight('C', 'IST', 'BGW', s.date, '14:00', provider.prices.C, 0)];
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
  let providerSrv: http.Server, hookSrv: http.Server, appSrv: http.Server;
  let pool: import('pg').Pool;
  let svc: typeof import('../src/lib/fly4allBookingService');
  const admin = () => new Client(base);
  let adminC: Client;

  before(async () => {
    const p = await startServer(async (req, res) => {
      const url = new URL(req.url!, 'http://x');
      res.setHeader('content-type', 'application/json');
      if (provider.mode === 'down') { res.statusCode = 500; return res.end('{"message":"boom"}'); }
      if (req.method === 'POST' && url.pathname.endsWith('/flights/search')) {
        const b = JSON.parse(await readBody(req));
        const id = `s${++provider.searches}`;
        searches.set(id, { origin: b.legs[0].origin, destination: b.legs[0].destination, date: b.legs[0].date });
        return res.end(JSON.stringify({ success: true, payload: { searchId: id } }));
      }
      const m = /\/flights\/search\/(s\d+)\/results$/.exec(url.pathname);
      if (m) {
        const s = searches.get(m[1])!;
        if (provider.mode === 'empty-incomplete') return res.end(JSON.stringify({ payload: { isComplete: false, totalFlights: 0, flights: [] } }));
        const flights = providerFlights(s);
        return res.end(JSON.stringify({ payload: { isComplete: true, totalFlights: flights.length, flights } }));
      }
      res.statusCode = 404; res.end('{}');
    });
    providerSrv = p.server;
    const h = await startServer(async (req, res) => {
      const body = JSON.parse((await readBody(req)) || '{}');
      if (webhook.fail) { res.statusCode = 500; return res.end('nope'); }
      webhook.received.push({ ...body, _secret: req.headers['x-rihla-secret'] });
      res.end('{}');
    });
    hookSrv = h.server;

    Object.assign(process.env, {
      DATABASE_URL: DB, NODE_ENV: 'test', FLY4ALL_LIVE: 'true', FLY4ALL_API_BASE: p.url, FLY4ALL_SEARCH_WAIT_MS: '15000', FLY4ALL_SETTLE_MS: '4000',
      N8N_BOOKING_WEBHOOK_URL: h.url, N8N_WEBHOOK_SECRET: 's3cret', ADMIN_NOTIFY_EMAIL: 'ops@example.com',
      RATE_LIMIT_MULTIPLIER: '100', ADMIN_EMAIL: 'admin@rihla.test', ADMIN_PASSWORD: 'Sup3r-Secret-Pass', FLY4ALL_SEED_ROUTES: 'false', FLY4ALL_REVALIDATE_MINUTES: '15',
    });
    const { Pool } = await import('pg');
    pool = new Pool({ connectionString: DB });
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');

    const { runMigrations } = await import('../src/db/migrate');
    await runMigrations();
    await runMigrations(); // idempotent
    svc = await import('../src/lib/fly4allBookingService');
    const { createApp } = await import('../src/index');
    const a = await startServer(createApp());
    appSrv = a.server; base = a.url;
    adminC = admin();
    const login = await adminC.post('/api/auth/login', { email: 'admin@rihla.test', password: 'Sup3r-Secret-Pass' });
    assert.equal(login.status, 200);
  });

  after(async () => {
    for (const s of [appSrv, providerSrv, hookSrv]) s?.close();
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

  test('search scrapes, hides the base fare and applies the admin raise instantly', async () => {
    assert.equal((await adminC.put('/api/admin/pricing', { flightsAdjustPct: 10, hotelsAdjustPct: 0, usdToIqd: 1450 })).status, 200);
    const c = new Client(base);
    const r = await c.get(`/api/fly4all/flights?from=BGW&to=IST&date=${D1}`);
    assert.equal(r.status, 200);
    assert.equal(r.json.count, 2, 'duplicate itinerary collapsed, EUR fare ignored');
    assert.deepEqual(r.json.offers.map((o: any) => o.price), [132, 165]); // 120 and 150 +10%
    assert.deepEqual(r.json.offers[1].via, ['AMM']);
    assert.ok(!/basePrice|base_price|markup/i.test(r.text), 'no wholesale data in the public response');

    await adminC.put('/api/admin/pricing', { flightsAdjustPct: 20, hotelsAdjustPct: 0, usdToIqd: 1450 });
    const again = await c.get(`/api/fly4all/flights?from=BGW&to=IST&date=${D1}`);
    assert.deepEqual(again.json.offers.map((o: any) => o.price), [144, 180]);
    assert.equal(provider.searches, 1, 'second request served from cache, no re-scrape');
  });

  test('settings expose the IQD rate', async () => {
    const r = await new Client(base).get('/api/meta/settings');
    assert.equal(r.json.usdToIqd, 1450);
  });

  test('a re-scrape updates prices in place (stable ids)', async () => {
    const c = new Client(base);
    const before = (await c.get(`/api/fly4all/flights?from=BGW&to=IST&date=${D1}`)).json.offers;
    provider.prices.A = 130;
    const r = await adminC.get(`/api/fly4all/flights?from=BGW&to=IST&date=${D1}&refresh=1`);
    assert.equal(r.status, 200);
    assert.equal(r.json.count, 2);
    assert.equal(r.json.offers[0].id, before[0].id);
    assert.equal(r.json.offers[0].price, 156); // 130 * 1.2
    const rows = await pool.query('SELECT count(*)::int AS n FROM fly4all_offers WHERE depart_date = $1', [D1]);
    assert.equal(rows.rows[0].n, 2, 'no duplicate rows');
    const nonAdmin = await c.get(`/api/fly4all/flights?from=BGW&to=IST&date=${D1}&refresh=1`);
    assert.equal(nonAdmin.status, 403);
  });

  test('an empty or partial provider answer never wipes good cached fares', async () => {
    provider.mode = 'empty-incomplete';
    const r = await adminC.get(`/api/fly4all/flights?from=BGW&to=IST&date=${D1}&refresh=1`);
    provider.mode = 'normal';
    assert.equal(r.status, 200);
    assert.equal(r.json.count, 2);
    const rows = await pool.query('SELECT count(*)::int AS n FROM fly4all_offers WHERE depart_date = $1', [D1]);
    assert.equal(rows.rows[0].n, 2);
  });

  test('provider outage serves stale fares instead of failing', async () => {
    await pool.query("UPDATE fly4all_offers SET fetched_at = now() - interval '3 hours' WHERE depart_date = $1", [D1]);
    provider.mode = 'down';
    const r = await new Client(base).get(`/api/fly4all/flights?from=BGW&to=IST&date=${D1}`);
    provider.mode = 'normal';
    assert.equal(r.status, 200);
    assert.equal(r.json.stale, true);
    assert.equal(r.json.count, 2);
  });

  test('input validation on search', async () => {
    const c = new Client(base);
    assert.equal((await c.get('/api/fly4all/flights?from=BGW&to=BGW&date=' + D1)).status, 400);
    assert.equal((await c.get('/api/fly4all/flights?from=BGW&to=ZZZ&date=' + D1)).json.code, 'UNKNOWN_AIRPORT');
    assert.equal((await c.get('/api/fly4all/flights?from=BGW&to=IST&date=2020-01-01')).status, 400);
  });

  let offers: any[] = [];
  test('quote prices every paying traveler server-side', async () => {
    const c = new Client(base);
    offers = (await c.get(`/api/fly4all/flights?from=BGW&to=IST&date=${D1}`)).json.offers;
    const q = await c.post('/api/fly4all/quote', { offerId: offers[0].id, adults: 2, children: 1, infants: 1 });
    assert.equal(q.status, 200);
    assert.equal(q.json.perPerson, 156);
    assert.equal(q.json.total, 468); // 3 paying travelers
    assert.equal(q.json.infantsNotPriced, true);
  });

  const bookBody = (offerId: string, total: number, extra: Record<string, unknown> = {}) => ({
    offerId, expectedTotal: total, passengers: [passenger(), passenger({ firstName: 'Sara', title: 'MRS', passport: 'B7654321' })], contact, payment: 'office', ...extra,
  });

  test('booking refuses a price the customer did not see', async () => {
    const r = await new Client(base).post('/api/fly4all/book', bookBody(offers[0].id, 100));
    assert.equal(r.status, 409);
    assert.equal(r.json.code, 'PRICE_CHANGED');
    assert.equal(r.json.newTotal, 312); // 2 x 156
  });

  let ref = '';
  test('booking succeeds, stores a snapshot and emails the admin the wholesale details', async () => {
    webhook.received.length = 0;
    const r = await new Client(base).post('/api/fly4all/book', bookBody(offers[0].id, 312, { idempotencyKey: 'idem-key-0123456789' }));
    assert.equal(r.status, 201, r.text);
    ref = r.json.ref;
    assert.match(ref, /^RHL-[A-Z0-9]{8}$/);
    assert.equal(r.json.total, 312);
    assert.equal(r.json.status, 'confirmed');
    assert.ok(!/basePrice|base_price|markup/i.test(r.text), 'customer response has no wholesale data');
    assert.equal(r.json.passengers[0].passport, '•••••567');

    await new Promise((res) => setTimeout(res, 300)); // email is sent right after the response
    const mail = webhook.received.find((m) => m.reference === ref);
    assert.ok(mail, 'webhook called');
    assert.equal(mail._secret, 's3cret');
    assert.equal(mail.adminNotifyEmail, 'ops@example.com');
    assert.equal(mail.pricing.basePrice, 260);   // 2 x 130 (Fly4all fare)
    assert.equal(mail.pricing.markupPercent, 20);
    assert.equal(mail.pricing.finalPrice, 312);
    assert.match(mail.htmlAdmin, /manual ticketing required/i);
    const row = await pool.query('SELECT admin_email_sent_at, contact_email FROM fly4all_bookings WHERE reference = $1', [ref]);
    assert.ok(row.rows[0].admin_email_sent_at);
    assert.equal(row.rows[0].contact_email, 'ali@example.com');
  });

  test('the same idempotency key does not create a second booking', async () => {
    const before = webhook.received.length;
    const r = await new Client(base).post('/api/fly4all/book', bookBody(offers[0].id, 312, { idempotencyKey: 'idem-key-0123456789' }));
    assert.equal(r.status, 200);
    assert.equal(r.json.duplicate, true);
    assert.equal(r.json.ref, ref);
    assert.equal(webhook.received.length, before);
  });

  test('lookup needs the booking email; the admin sees wholesale numbers', async () => {
    const c = new Client(base);
    assert.equal((await c.get(`/api/fly4all/bookings/${ref}`)).status, 404);
    assert.equal((await c.get(`/api/fly4all/bookings/${ref}?email=other@example.com`)).status, 404);
    const ok = await c.get(`/api/fly4all/bookings/${ref}?email=ALI@example.com`);
    assert.equal(ok.status, 200);
    assert.ok(!/basePrice|markup/i.test(ok.text));
    const list = await adminC.get('/api/fly4all/bookings');
    const row = list.json.bookings.find((b: any) => b.ref === ref);
    assert.equal(row.basePrice, 260);
    assert.equal(row.markupPercent, 20);
  });

  test('if the email channel is down the booking is kept and can be re-sent', async () => {
    webhook.fail = true;
    const r = await new Client(base).post('/api/fly4all/book', bookBody(offers[1].id, 360, { idempotencyKey: 'idem-key-down-000001' }));
    assert.equal(r.status, 201, r.text);
    await new Promise((res) => setTimeout(res, 400)); // the email attempt happens right after the response
    webhook.fail = false;
    const st = await adminC.get('/api/fly4all/status');
    assert.ok(st.json.unsentBookingEmails >= 1);
    const resend = await adminC.post(`/api/fly4all/bookings/${r.json.ref}/resend-email`);
    assert.equal(resend.json.sent, true);
    assert.equal((await adminC.get('/api/fly4all/status')).json.unsentBookingEmails, 0);
  });

  test('a stale fare is re-checked and a changed price blocks the booking', async () => {
    await pool.query("UPDATE fly4all_offers SET fetched_at = now() - interval '30 minutes' WHERE depart_date = $1", [D1]);
    provider.prices.A = 200; // fare rose to 200 -> 240 for the customer
    const r = await new Client(base).post('/api/fly4all/book', bookBody(offers[0].id, 312));
    provider.prices.A = 130;
    assert.equal(r.status, 409);
    assert.equal(r.json.code, 'PRICE_CHANGED');
    assert.equal(r.json.newTotal, 480);
    await adminC.get(`/api/fly4all/flights?from=BGW&to=IST&date=${D1}&refresh=1`);
  });

  test('round trips are priced per leg and booked together', async () => {
    const c = new Client(base);
    const back = (await c.get(`/api/fly4all/flights?from=IST&to=BGW&date=${D2}`)).json.offers;
    const out = (await c.get(`/api/fly4all/flights?from=BGW&to=IST&date=${D1}`)).json.offers;
    const q = await c.post('/api/fly4all/quote', { offerId: out[0].id, returnOfferId: back[0].id, adults: 1 });
    assert.equal(q.json.total, 156 + 108); // 130*1.2 + 90*1.2
    const r = await c.post('/api/fly4all/book', { ...bookBody(out[0].id, 264), returnOfferId: back[0].id, passengers: [passenger()] });
    assert.equal(r.status, 201, r.text);
    assert.equal(r.json.inbound.from, 'IST');
    const wrong = await c.post('/api/fly4all/book', { ...bookBody(out[0].id, 264), returnOfferId: out[1].id, passengers: [passenger()] });
    assert.equal(wrong.json.code, 'BAD_TRIP');
  });

  test('passenger data problems are rejected before any money moves', async () => {
    const c = new Client(base);
    const bad = await c.post('/api/fly4all/book', bookBody(offers[0].id, 156, { passengers: [passenger({ firstName: 'علي' })] }));
    assert.equal(bad.status, 400);
    const expired = await c.post('/api/fly4all/book', bookBody(offers[0].id, 156, { passengers: [passenger({ passportExpiry: ymd(60) })] }));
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
    const f = await agencyC.get(`/api/fly4all/flights?from=BGW&to=IST&date=${D1}`);
    assert.equal(f.json.agencyRate, true);
    assert.equal(f.json.offers[0].price, 140.4);        // 156 * 0.9
    assert.equal(f.json.offers[0].publicPrice, 156);

    // Self-service top-up must NOT credit the wallet
    const t = await agencyC.post('/api/agency/wallet/topup', { amount: 500, method: 'bank', reference: 'TX-1' });
    assert.equal(t.status, 201);
    assert.equal((await agencyC.get('/api/agency/wallet')).json.balance, 0);
    const insufficient = await agencyC.post('/api/fly4all/book', bookBody(f.json.offers[0].id, 280.8, { payment: 'wallet' }));
    assert.equal(insufficient.json.code, 'INSUFFICIENT_BALANCE');

    // Admin approves -> credited once
    const pending = (await adminC.get('/api/admin/topups?status=pending')).json;
    assert.equal(pending.length, 1);
    assert.equal((await adminC.post(`/api/admin/topups/${pending[0].id}/approve`)).status, 200);
    assert.equal((await adminC.post(`/api/admin/topups/${pending[0].id}/approve`)).status, 409);
    assert.equal((await agencyC.get('/api/agency/wallet')).json.balance, 500);

    // Book from the wallet at the agency price
    const b = await agencyC.post('/api/fly4all/book', bookBody(f.json.offers[0].id, 280.8, { payment: 'wallet', idempotencyKey: 'agency-idem-00000001' }));
    assert.equal(b.status, 201, b.text);
    assert.equal(b.json.total, 280.8);
    assert.equal((await agencyC.get('/api/agency/wallet')).json.balance, 219.2);
    const mine = await agencyC.get('/api/bookings');
    assert.equal(mine.json.length, 1);
    assert.equal(mine.json[0].publicTotal, 312);

    // Cancelling refunds the wallet exactly once
    assert.equal((await agencyC.post(`/api/bookings/${b.json.ref}/cancel`)).status, 200);
    assert.equal((await agencyC.post(`/api/bookings/${b.json.ref}/cancel`)).status, 200);
    assert.equal((await agencyC.get('/api/agency/wallet')).json.balance, 500);
    const tx = (await agencyC.get('/api/agency/wallet')).json.transactions.map((x: any) => x.type).sort();
    assert.deepEqual(tx, ['booking', 'refund', 'topup']);
  });

  test('wallet payment is refused for non-agencies', async () => {
    const r = await new Client(base).post('/api/fly4all/book', bookBody(offers[0].id, 312, { payment: 'wallet' }));
    assert.equal(r.status, 403);
  });

  test('registered customers see only their own bookings', async () => {
    const a = new Client(base), b = new Client(base);
    assert.equal((await a.post('/api/auth/register', { name: 'Cust A', email: 'a@example.com', password: 'password-a-1' })).status, 201);
    assert.equal((await b.post('/api/auth/register', { name: 'Cust B', email: 'b@example.com', password: 'password-b-1' })).status, 201);
    const r = await a.post('/api/fly4all/book', bookBody(offers[0].id, 312));
    assert.equal(r.status, 201, r.text);
    assert.equal((await a.get('/api/bookings')).json.length, 1);
    assert.equal((await b.get('/api/bookings')).json.length, 0);
    assert.equal((await b.post(`/api/bookings/${r.json.ref}/cancel`)).status, 404);
    assert.equal((await a.get(`/api/fly4all/bookings/${r.json.ref}`)).status, 200, 'owner needs no email');
  });

  test('customers cannot cancel a ticketed booking; admin can', async () => {
    const a = new Client(base);
    await a.post('/api/auth/login', { email: 'a@example.com', password: 'password-a-1' });
    const mine = (await a.get('/api/bookings')).json[0];
    await adminC.patch(`/api/fly4all/bookings/${mine.ref}/status`, { status: 'ticketed' });
    const r = await a.post(`/api/bookings/${mine.ref}/cancel`);
    assert.equal(r.status, 409);
    assert.equal(r.json.code, 'ALREADY_TICKETED');
    assert.equal((await adminC.patch(`/api/fly4all/bookings/${mine.ref}/status`, { status: 'cancelled' })).status, 200);
  });

  test('access control and origin allowlist', async () => {
    const anon = new Client(base);
    assert.equal((await anon.get('/api/admin/overview')).status, 401);
    const cust = new Client(base);
    await cust.post('/api/auth/login', { email: 'a@example.com', password: 'password-a-1' });
    assert.equal((await cust.get('/api/admin/overview')).status, 403);
    assert.equal((await cust.get('/api/agency/overview')).status, 403);
    assert.equal((await cust.get('/api/fly4all/bookings')).status, 403);
    const evil = await fetch(base + '/api/auth/me', { headers: { origin: 'https://evil.example' } });
    assert.equal(evil.status, 403);
    const wrong = await new Client(base).post('/api/auth/login', { email: 'a@example.com', password: 'nope-nope-nope' });
    assert.equal(wrong.status, 401);
  });

  test('admin overview and agency dashboards read the real bookings', async () => {
    const ov = await adminC.get('/api/admin/overview');
    assert.equal(ov.json.totals.bookings, 3, 'cancelled bookings are not counted');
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

  test('home page shows the cheapest upcoming fare with the raise applied', async () => {
    await pool.query(`INSERT INTO fly4all_watch_routes (from_iata, to_iata) VALUES ('BGW','IST') ON CONFLICT DO NOTHING`);
    const r = await new Client(base).get('/api/content/home');
    assert.equal(r.json.destinations[0].code, 'IST');
    assert.equal(r.json.destinations[0].from, 156);
  });

  test('health endpoints', async () => {
    assert.equal((await fetch(base + '/health')).status, 200);
    const h = await new Client(base).get('/api/health');
    assert.equal(h.json.db, true);
  });
});
