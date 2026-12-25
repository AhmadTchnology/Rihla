import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quote } from '../src/lib/fly4allPricing';
import { cheapestPerItinerary, mapFlight, offerId } from '../src/scrapers/fly4all/scraper';
import { validatePassengers, createBookingSchema } from '../src/lib/fly4allBookingService';

const P = { from: 'BGW', to: 'IST', date: '2027-02-10' };

test('quote multiplies by paying travelers and rounds per person', () => {
  const q = quote([100.01], 10, 0, { adults: 2, children: 1, infants: 1 });
  assert.equal(q.publicPerPerson, 110.01);
  assert.equal(q.total, 330.03); // 3 paying travelers, infant not priced
  assert.equal(q.base, 300.03);
});

test('quote applies the raise per leg and the agency discount after it', () => {
  const q = quote([100, 80.5], 7.5, 10, { adults: 1, children: 0, infants: 0 });
  assert.equal(q.publicPerPerson, 194.04); // 107.50 + 86.54, each leg rounded separately
  assert.equal(q.perPerson, Math.round(q.publicPerPerson * 0.9 * 100) / 100);
  assert.equal(q.total, q.perPerson);
});

test('negative raise lowers the price', () => {
  assert.equal(quote([200], -5, 0, { adults: 1, children: 0, infants: 0 }).total, 190);
});

const flight = (id: string, price: number, extra: Record<string, unknown> = {}) => ({
  id,
  pricing: { totalPrice: price, currency: { code: 'USD' }, adult: { total: price, count: 1 } },
  legs: [{
    origin: { code: 'BGW' }, destination: { code: 'IST' }, departure: '2027-02-10T08:00:00', arrival: '2027-02-10T11:00:00',
    duration: 180, stops: 1, airline: { name: 'Test Air', logos: { circle: 'https://cdn/x.png' } },
    segments: [
      { flightNumber: 'TA100', airline: { name: 'Test Air' }, destination: { code: 'AMM' } },
      { flightNumber: 'TA200', airline: { name: 'Test Air' }, destination: { code: 'IST' } },
    ],
  }],
  ...extra,
});

test('offer ids are stable across searches and ignore price and the provider id', () => {
  const a = mapFlight(flight('search-1-abc', 120), P)!;
  const b = mapFlight(flight('search-2-xyz', 135), P)!;
  assert.equal(a.id, b.id);
  assert.deepEqual(a.via, ['AMM']);
  assert.equal(a.stops, 1);
  assert.deepEqual(a.flightNumbers, ['TA100', 'TA200']);
});

test('different flights get different ids', () => {
  const x = mapFlight(flight('1', 100), P)!;
  const y = mapFlight({ ...flight('2', 100), legs: [{ ...flight('2', 100).legs[0], departure: '2027-02-10T09:00:00' }] }, P)!;
  assert.notEqual(x.id, y.id);
  assert.equal(offerId(P, x), x.id);
});

test('non-USD and zero-priced fares are dropped', () => {
  assert.equal(mapFlight(flight('1', 100, { pricing: { totalPrice: 100, currency: { code: 'EUR' } } }), P), null);
  assert.equal(mapFlight(flight('1', 0), P), null);
});

test('duplicates collapse to the cheapest fare', () => {
  const a = mapFlight(flight('1', 150), P)!;
  const b = mapFlight(flight('2', 120), P)!;
  const out = cheapestPerItinerary([a, b]);
  assert.equal(out.length, 1);
  assert.equal(out[0].price, 120);
});

const pax = (type: 'adult' | 'child' | 'infant', dob: string, passportExpiry = '2035-01-01') =>
  createBookingSchema.shape.passengers.element.parse({
    type, firstName: 'Ali', lastName: 'Hassan', dob, passport: 'A1234567', passportExpiry, nationality: 'Iraqi',
  });

test('passenger rules: ages, infants per adult, passport validity', () => {
  const ok = validatePassengers([pax('adult', '1990-05-01'), pax('child', '2020-01-01'), pax('infant', '2026-06-01')], '2027-02-10', '2027-02-10', false);
  assert.deepEqual(ok, { adults: 1, children: 1, infants: 1 });
  assert.throws(() => validatePassengers([pax('adult', '2020-01-01')], '2027-02-10', '2027-02-10', false), /does not match the adult/);
  assert.throws(() => validatePassengers([pax('adult', '1990-05-01'), pax('infant', '2026-06-01'), pax('infant', '2026-07-01')], '2027-02-10', '2027-02-10', false), /Each infant needs an adult/);
  assert.throws(() => validatePassengers([pax('adult', '1990-05-01', '2027-04-01')], '2027-02-10', '2027-02-10', false), /valid for at least 6 months/);
  assert.throws(() => validatePassengers(Array.from({ length: 10 }, () => pax('adult', '1990-05-01')), '2027-02-10', '2027-02-10', false), /At most 9/);
  assert.equal(validatePassengers(Array.from({ length: 10 }, () => pax('adult', '1990-05-01')), '2027-02-10', '2027-02-10', true).adults, 10);
});

test('names must be latin letters and are upper-cased', () => {
  assert.throws(() => createBookingSchema.shape.passengers.element.parse({ type: 'adult', firstName: 'علي', lastName: 'Hassan', dob: '1990-01-01', passport: 'A1234567', passportExpiry: '2035-01-01', nationality: 'Iraqi' }));
  assert.equal(pax('adult', '1990-05-01').firstName, 'ALI');
});

test('client IP is only trusted from the proxy that knows the shared secret', async () => {
  const { config } = await import('../src/config');
  config.proxySecret = 'shared-secret-value';
  const { clientIp } = await import('../src/lib/auth');
  const mk = (h: Record<string, string>) => ({ header: (k: string) => h[k.toLowerCase()], ip: '10.0.0.5' }) as any;
  assert.equal(clientIp(mk({ 'x-rihla-client-ip': '9.9.9.9', 'x-rihla-proxy-secret': 'shared-secret-value' })), '9.9.9.9');
  assert.equal(clientIp(mk({ 'x-rihla-client-ip': '9.9.9.9', 'x-rihla-proxy-secret': 'wrong' })), '10.0.0.5');
  assert.equal(clientIp(mk({ 'x-rihla-client-ip': '9.9.9.9' })), '10.0.0.5');
});
