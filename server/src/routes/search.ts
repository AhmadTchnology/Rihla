import { Router } from 'express';
import { z } from 'zod';
import { airports, airportByCode } from '../data/airports';
import { hotelCities, hotels } from '../data/hotels';
import { services } from '../data/services';
import { buildOffers, paxFactor, shiftDate, type FlightQuery } from '../lib/flights';
import { findHotel, nightsBetween, searchHotels, stayRoom, type HotelQuery } from '../lib/hotels';
import { applyPricing, isAgencyRate } from '../lib/pricing';
import { HttpError } from '../lib/auth';
import { db } from '../store';
import { randomUUID } from 'crypto';

export const search = Router();

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const today = () => new Date().toISOString().slice(0, 10);
const int = (min: number, max: number, def: number) => z.coerce.number().int().min(min).max(max).default(def);

export const flightSchema = z.object({
  from: z.string().length(3).transform((s) => s.toUpperCase()),
  to: z.string().length(3).transform((s) => s.toUpperCase()),
  date,
  returnDate: date.optional(),
  adults: int(1, 60, 1), children: int(0, 20, 0), infants: int(0, 20, 0),
  cabin: z.enum(['economy', 'premium', 'business']).default('economy'),
});

export function checkFlightQuery(q: FlightQuery) {
  if (!airportByCode.has(q.from) || !airportByCode.has(q.to)) throw new HttpError(400, 'Unknown airport', 'BAD_QUERY');
  if (q.from === q.to) throw new HttpError(400, 'Origin and destination must differ', 'BAD_QUERY');
  if (q.date < today()) throw new HttpError(400, 'Departure date is in the past', 'BAD_QUERY');
  if (q.returnDate && q.returnDate < q.date) throw new HttpError(400, 'Return date is before departure', 'BAD_QUERY');
  if (q.infants > q.adults) throw new HttpError(400, 'Each infant needs an adult', 'BAD_QUERY');
}

export const hotelSchema = z.object({
  cityId: z.string().min(2).max(4).transform((s) => s.toUpperCase()),
  checkIn: date, checkOut: date, rooms: int(1, 10, 1), guests: int(1, 30, 2),
});

export function checkHotelQuery(q: HotelQuery) {
  if (q.checkIn < today()) throw new HttpError(400, 'Check-in date is in the past', 'BAD_QUERY');
  if (q.checkOut <= q.checkIn) throw new HttpError(400, 'Check-out must be after check-in', 'BAD_QUERY');
  if (nightsBetween(q.checkIn, q.checkOut) > 30) throw new HttpError(400, 'Stays are limited to 30 nights', 'BAD_QUERY');
}

search.get('/meta/airports', (_req, res) => res.json(airports));
search.get('/meta/hotel-cities', (_req, res) => res.json(hotelCities));

search.get('/flights/search', (req, res) => {
  const raw = { ...req.query, returnDate: req.query.ret || undefined };
  const q = flightSchema.parse(raw) as FlightQuery;
  checkFlightQuery(q);
  const m = paxFactor(q);

  const offers = buildOffers(q).map((o) => {
    const total = applyPricing('flights', o.fareAdult * m, req.auth);
    const adult = applyPricing('flights', o.fareAdult, req.auth);
    return { id: o.id, airline: o.airline, outbound: o.outbound, inbound: o.inbound, perAdult: adult.price, price: total.price, publicPrice: total.publicPrice };
  });

  const dateStrip = [-3, -2, -1, 0, 1, 2, 3].map((off) => {
    const d = shiftDate(q.date, off);
    if (d < today()) return { date: d, price: null as number | null };
    const rd = q.returnDate ? shiftDate(q.returnDate, off) : undefined;
    const cheapest = buildOffers({ ...q, date: d, returnDate: rd })[0];
    return { date: d, price: cheapest ? applyPricing('flights', cheapest.fareAdult * m, req.auth).price : null };
  });

  res.json({ query: q, offers, dateStrip, agencyRate: isAgencyRate(req.auth) });
});

search.get('/hotels/search', (req, res) => {
  const q = hotelSchema.parse(req.query) as HotelQuery;
  checkHotelQuery(q);
  const { city, list } = searchHotels(q);
  const result = list.map(({ hotel, nightlyBase, baseTotal, nights }) => {
    const p = applyPricing('hotels', baseTotal, req.auth);
    const { rooms: _rooms, ...rest } = hotel;
    return { ...rest, nights, nightly: Math.round(p.price / nights / q.rooms), total: p.price, publicTotal: p.publicPrice, nightlyBase };
  });
  res.json({ query: q, city, nights: nightsBetween(q.checkIn, q.checkOut), hotels: result, agencyRate: isAgencyRate(req.auth) });
});

search.get('/hotels/:id', (req, res) => {
  const hotel = findHotel(req.params.id);
  if (!hotel) throw new HttpError(404, 'Hotel not found', 'NOT_FOUND');
  const q = hotelSchema.parse({ cityId: hotel.cityId, ...req.query }) as HotelQuery;
  checkHotelQuery(q);
  const rooms = hotel.rooms.map((r) => {
    const s = stayRoom(hotel, r, q);
    const p = applyPricing('hotels', s.base, req.auth);
    return { ...r, nights: s.nights, total: p.price, publicTotal: p.publicPrice, nightlyShown: Math.round(p.price / s.nights / q.rooms) };
  });
  res.json({ query: q, hotel: { ...hotel, rooms }, city: hotelCities.find((c) => c.id === hotel.cityId), agencyRate: isAgencyRate(req.auth) });
});

/** Home page: cheapest fare from Baghdad in about three weeks, plus a few hotels. */
search.get('/content/home', (req, res) => {
  const d = shiftDate(today(), 21);
  const codes = ['IST', 'DXB', 'TBS', 'CAI', 'AMM', 'KUL', 'BEY', 'GYD'];
  const destinations = codes.map((to) => {
    const o = buildOffers({ from: 'BGW', to, date: d, adults: 1, children: 0, infants: 0, cabin: 'economy' })[0];
    const a = airportByCode.get(to)!;
    return { code: to, cityEn: a.cityEn, cityAr: a.cityAr, countryEn: a.countryEn, countryAr: a.countryAr, from: o ? applyPricing('flights', o.fareAdult, req.auth).price : null };
  });
  const picks = ['ist-2', 'dxb-1', 'tbs-1', 'njf-1'].map((id) => {
    const h = hotels.find((x) => x.id === id)!;
    const { rooms: _r, ...rest } = h;
    return { ...rest, nightly: applyPricing('hotels', h.nightly, req.auth).price };
  });
  res.json({ destinations, hotels: picks, date: d });
});

search.get('/services/:type', (req, res) => {
  const list = (services as Record<string, unknown>)[req.params.type];
  if (!list) throw new HttpError(404, 'Unknown service', 'NOT_FOUND');
  res.json(list);
});

search.post('/requests', (req, res) => {
  const body = z.object({
    service: z.enum(['groups', 'visa', 'insurance', 'esim', 'contact']),
    name: z.string().trim().min(2).max(80), phone: z.string().trim().min(6).max(25),
    details: z.string().trim().max(1000).default(''),
  }).parse(req.body);
  db.requests.unshift({ id: randomUUID(), ...body, createdAt: new Date().toISOString() });
  res.status(201).json({ ok: true });
});
