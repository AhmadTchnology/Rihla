import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quote } from '../src/lib/pricing';
import { mapShatiOffer, type ShatiOffer } from '../src/lib/providers/shati';
import { mapInventory, e164 } from '../src/lib/providers/safarara';
import { nationalityIso2 } from '../src/lib/countries';
import { validatePassengers, createBookingSchema } from '../src/lib/bookingService';

const P = { from: 'BGW', to: 'IKA', date: '2027-02-10' };
const ONE = { adults: 1, children: 0, infants: 0 };

test('quote totals never lose cents and legs add up', () => {
  const three = { adults: 3, children: 0, infants: 0 };
  assert.equal(quote([100], 0, 0, three).total, 100);
  const q = quote([100, 80.5], 7.5, 10, three);
  assert.equal(q.publicTotal, 194.04);
  assert.equal(q.total, 174.64);
  assert.equal(q.base, 180.5);
});

const seg = (o: string, d: string, dep: string, arr: string, extra = {}) => ({
  departure_date_time: dep, arrival_date_time: arr, flight_duration: 120, flight_number: 'TA1', baggage: '30KG', remaining_seats: 4,
  airline: { name: 'Test Air' }, origin_airport: { iata_code: o }, destination_airport: { iata_code: d }, ...extra,
});
const offer = (over: Partial<ShatiOffer> = {}): ShatiOffer => ({
  offer_id: 'abc', prices: { adult_total: '100.00', total: '250.00', currency_code: 'USD' },
  directions: [{ segments: [
    seg('BGW', 'DXB', '2027-02-10T08:00:00', '2027-02-10T11:00:00'),
    seg('DXB', 'IKA', '2027-02-10 14:00:00', '2027-02-10 16:00:00'),
  ] }],
  ...over,
});

test('Shati offers keep the whole-mix total, segments, baggage, seats and layover time', () => {
  const m = mapShatiOffer(offer(), P, { adults: 2, children: 0, infants: 1 })!;
  assert.equal(m.price, 250);
  assert.equal(m.durationMinutes, 120 + 180 + 120);
  assert.deepEqual(m.via, ['DXB']);
  assert.equal(m.segments.length, 2);
  assert.equal(m.baggage, '30KG');
  assert.equal(m.seatsLeft, 4);
});

test('unusable offers are dropped', () => {
  assert.equal(mapShatiOffer(offer({ prices: { total: '100', currency_code: 'EUR' } }), P, ONE), null, 'no rate for EUR');
  assert.equal(mapShatiOffer(offer({ prices: { adult_total: '100' } }), P, { adults: 2, children: 0, infants: 0 }), null);
  assert.equal(mapShatiOffer(offer(), P, { adults: 5, children: 0, infants: 0 }), null, 'not enough seats');
});

test('provider currencies are converted to USD and the quoted amount is kept', () => {
  const m = mapShatiOffer(offer({ prices: { total: '38.450', currency_code: 'OMR' } }), P, ONE, { OMR: 0.3845 })!;
  assert.equal(m.price, 100);
  assert.equal(m.providerAmount, '38.450');
  const s = mapInventory({ inventoryId: 'x1', price: { currency: 'IRR', total: 90_000_000 }, routes: [{ segments: [{
    flightNumber: '12', departureTime: '2027-02-10T08:00:00', arrivalTime: '2027-02-10T10:00:00', durationMinutes: 120,
    operatingAirlineCode: 'W5', originAirportCode: 'BGW', destinationAirportCode: 'IKA', baggage: [{ passengerTypeCode: 'ADT', amount: 30, unit: 'KG' }],
  }] }] }, P, ONE, { IRR: 900_000 })!;
  assert.equal(s.price, 100);
  assert.equal(s.airline, 'Mahan Air');
  assert.deepEqual(s.flightNumbers, ['W512']);
  assert.equal(s.baggage, '30 KG');
  assert.equal(e164('0770 123-4567'), '+9647701234567');
});

test('nationality is never guessed', () => {
  assert.equal(nationalityIso2('Iraqi'), 'IQ');
  assert.equal(nationalityIso2('إيراني'), 'IR');
  assert.equal(nationalityIso2('uk'), 'GB');
  assert.equal(nationalityIso2('se'), 'SE');
  assert.equal(nationalityIso2('Atlantean'), null);
  assert.equal(nationalityIso2('zz'), null);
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
