/**
 * Mock API for client-side fallback (Netlify static hosting, demo mode, etc.)
 * Provides the same interface as the real API but uses local mock data.
 */

import type { Airport, HotelCity } from './types';
import type { FlightQuery, FlightSearch, FlightOffer, Leg, HotelSearch, HotelQuery } from './types';

// Re-export mock data from server (or define locally)
import { airports as serverAirports } from '../../server/src/data/airports';
import { hotelCities as serverHotelCities } from '../../server/src/data/hotels';
import { airlines as serverAirlines } from '../../server/src/data/airlines';
import { hotels as serverHotels } from '../../server/src/data/hotels';
import { services as serverServices } from '../../server/src/data/services';
import { buildOffers, paxFactor, shiftDate } from '../../server/src/lib/flights';
import { searchHotels, findHotel, nightsBetween, stayRoom } from '../../server/src/lib/hotels';
import { applyPricing, isAgencyRate } from '../../server/src/lib/pricing';
import { HttpError } from '../../server/src/lib/auth';

// Type conversion from server types to client types
const airports: Airport[] = serverAirports.map(a => ({
  code: a.code,
  cityEn: a.cityEn,
  cityAr: a.cityAr,
  countryEn: a.countryEn,
  countryAr: a.countryAr,
  nameEn: a.nameEn,
  lat: a.lat,
  lon: a.lon,
  tz: a.tz,
}));

const hotelCities: HotelCity[] = serverHotelCities;

const airlines = serverAirlines;

const hotels = serverHotels;

const services = serverServices;

// Mock auth context (no real auth in static mode)
const mockAuth = { role: 'visitor' as const, discountPct: 0 };

function today() {
  return new Date().toISOString().slice(0, 10);
}

function mockRequest<T>(data: T): Promise<T> {
  // Simulate network delay
  return new Promise(resolve => setTimeout(() => resolve(data), 150 + Math.random() * 200));
}

export const mockApi = {
  // Meta endpoints
  getAirports: () => mockRequest<Airport[]>(airports),
  getHotelCities: () => mockRequest<HotelCity[]>(hotelCities),

  // Flights
  searchFlights: (params: URLSearchParams) => {
    const q: FlightQuery = {
      from: params.get('from')!,
      to: params.get('to')!,
      date: params.get('date')!,
      returnDate: params.get('ret') || undefined,
      adults: parseInt(params.get('adults') || '1'),
      children: parseInt(params.get('children') || '0'),
      infants: parseInt(params.get('infants') || '0'),
      cabin: (params.get('cabin') as FlightQuery['cabin']) || 'economy',
    };

    const m = paxFactor(q);
    const offers = buildOffers(q).map((o) => {
      const total = applyPricing('flights', o.fareAdult * m, mockAuth);
      const adult = applyPricing('flights', o.fareAdult, mockAuth);
      return {
        id: o.id,
        airline: o.airline,
        outbound: o.outbound,
        inbound: o.inbound,
        perAdult: adult.price,
        price: total.price,
        publicPrice: total.publicPrice,
      };
    });

    const dateStrip = [-3, -2, -1, 0, 1, 2, 3].map((off) => {
      const d = shiftDate(q.date, off);
      if (d < today()) return { date: d, price: null as number | null };
      const rd = q.returnDate ? shiftDate(q.returnDate!, off) : undefined;
      const cheapest = buildOffers({ ...q, date: d, returnDate: rd })[0];
      return { date: d, price: cheapest ? applyPricing('flights', cheapest.fareAdult * m, mockAuth).price : null };
    });

    return mockRequest<FlightSearch>({
      query: q,
      offers,
      dateStrip,
      agencyRate: isAgencyRate(mockAuth),
    });
  },

  // Hotels
  searchHotels: (params: URLSearchParams) => {
    const q: HotelQuery = {
      cityId: params.get('cityId')!,
      checkIn: params.get('checkIn')!,
      checkOut: params.get('checkOut')!,
      rooms: parseInt(params.get('rooms') || '1'),
      guests: parseInt(params.get('guests') || '2'),
    };

    const { city, list } = searchHotels(q);
    const result = list.map(({ hotel, nightlyBase, baseTotal, nights }) => {
      const p = applyPricing('hotels', baseTotal, mockAuth);
      const { rooms: _rooms, ...rest } = hotel;
      return { ...rest, nights, nightly: Math.round(p.price / nights / q.rooms), total: p.price, publicTotal: p.publicPrice, nightlyBase };
    });

    return mockRequest<HotelSearch>({
      query: q,
      city,
      nights: nightsBetween(q.checkIn, q.checkOut),
      hotels: result,
      agencyRate: isAgencyRate(mockAuth),
    });
  },

  getHotel: (id: string, params: URLSearchParams) => {
    const hotel = findHotel(id);
    if (!hotel) throw new HttpError(404, 'Hotel not found', 'NOT_FOUND');

    const q: HotelQuery = {
      cityId: hotel.cityId,
      checkIn: params.get('checkIn')!,
      checkOut: params.get('checkOut')!,
      rooms: parseInt(params.get('rooms') || '1'),
      guests: parseInt(params.get('guests') || '2'),
    };

    const rooms = hotel.rooms.map((r) => {
      const s = stayRoom(hotel, r, q);
      const p = applyPricing('hotels', s.base, mockAuth);
      return { ...r, nights: s.nights, total: p.price, publicTotal: p.publicPrice, nightlyShown: Math.round(p.price / s.nights / q.rooms) };
    });

    return mockRequest({
      query: q,
      hotel: { ...hotel, rooms },
      city: hotelCities.find((c) => c.id === hotel.cityId),
      agencyRate: isAgencyRate(mockAuth),
    });
  },

  // Home content
  getHomeContent: () => {
    const d = shiftDate(today(), 21);
    const codes = ['IST', 'DXB', 'TBS', 'CAI', 'AMM', 'KUL', 'BEY', 'GYD'];
    const airportByCode = new Map(airports.map(a => [a.code, a]));

    const destinations = codes.map((to) => {
      const o = buildOffers({ from: 'BGW', to, date: d, adults: 1, children: 0, infants: 0, cabin: 'economy' })[0];
      const a = airportByCode.get(to)!;
      return { code: to, cityEn: a.cityEn, cityAr: a.cityAr, countryEn: a.countryEn, countryAr: a.countryAr, from: o ? applyPricing('flights', o.fareAdult, mockAuth).price : null };
    });

    const picks = ['ist-2', 'dxb-1', 'tbs-1', 'njf-1'].map((id) => {
      const h = hotels.find((x) => x.id === id)!;
      const { rooms: _r, ...rest } = h;
      return { ...rest, nightly: applyPricing('hotels', h.nightly, mockAuth).price };
    });

    return mockRequest({ destinations, hotels: picks, date: d });
  },

  // Services
  getServices: (type: string) => {
    const list = (services as Record<string, unknown>)[type];
    if (!list) throw new HttpError(404, 'Unknown service', 'NOT_FOUND');
    return mockRequest(list);
  },

  // Auth (mock - always fails in static mode)
  login: () => Promise.reject(new HttpError(401, 'Not available in demo mode', 'DEMO_MODE')),
  register: () => Promise.reject(new HttpError(401, 'Not available in demo mode', 'DEMO_MODE')),
  logout: () => mockRequest({ ok: true }),
  me: () => mockRequest({ user: null, agency: null }),

  // Bookings (mock)
  createBooking: () => Promise.reject(new HttpError(401, 'Not available in demo mode', 'DEMO_MODE')),
  getBooking: () => Promise.reject(new HttpError(401, 'Not available in demo mode', 'DEMO_MODE')),
};

// Helper to detect if we're in demo/static mode
export function isDemoMode(): boolean {
  // Check if we're on Netlify (no backend) or explicitly in demo mode
  return import.meta.env.PROD && !import.meta.env.VITE_API_URL;
}