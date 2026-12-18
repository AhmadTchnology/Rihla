import { Router } from 'express';
import { randomInt } from 'crypto';
import { z } from 'zod';
import { airportByCode } from '../data/airports';
import { findHotel, nightsBetween, stayRoom, type HotelQuery } from '../lib/hotels';
import { buildOffers, paxFactor, type FlightQuery } from '../lib/flights';
import { applyPricing } from '../lib/pricing';
import { HttpError, requireRole } from '../lib/auth';
import { addTx, db } from '../store';
import { checkFlightQuery, checkHotelQuery, flightSchema, hotelSchema } from './search';
import type { Booking } from '../types';

export const bookings = Router();

const passenger = z.object({
  type: z.enum(['adult', 'child', 'infant']),
  firstName: z.string().trim().min(1).max(60),
  lastName: z.string().trim().min(1).max(60),
  dob: z.string().max(10).optional(),
  passport: z.string().trim().max(20).optional(),
});
const contact = z.object({ email: z.string().trim().email().max(120), phone: z.string().trim().min(6).max(25) });
const payment = z.enum(['wallet', 'qicard', 'zaincash', 'fastpay', 'card', 'office']);

const body = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('flight'), query: flightSchema, offerId: z.string().min(2).max(40),
    passengers: z.array(passenger).min(1).max(60), contact, payment,
  }),
  z.object({
    kind: z.literal('hotel'), hotelId: z.string(), roomId: z.string(), query: hotelSchema.omit({ cityId: true }),
    passengers: z.array(passenger).min(1).max(30), contact, payment,
  }),
]);

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newRef = () => 'RH' + Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');

bookings.post('/', (req, res) => {
  const data = body.parse(req.body);
  const viewer = req.auth;
  const agency = viewer?.agency;
  const isAgency = viewer?.user.role === 'agency';

  let total: number;
  let publicTotal: number;
  let summary: Booking['summary'];

  if (data.kind === 'flight') {
    const q = data.query as FlightQuery;
    checkFlightQuery(q);
    const offer = buildOffers(q).find((o) => o.id === data.offerId);
    if (!offer) throw new HttpError(409, 'This fare is no longer available. Search again to see current prices.', 'OFFER_EXPIRED');
    const counts = { adult: q.adults, child: q.children, infant: q.infants };
    for (const t of ['adult', 'child', 'infant'] as const) {
      if (data.passengers.filter((p) => p.type === t).length !== counts[t]) throw new HttpError(400, 'Passenger list does not match the search', 'BAD_PASSENGERS');
    }
    const p = applyPricing('flights', offer.fareAdult * paxFactor(q), viewer);
    total = p.price; publicTotal = p.publicPrice;
    const a = airportByCode.get(q.from)!;
    const b = airportByCode.get(q.to)!;
    const nos = [offer.outbound.flightNo, offer.inbound?.flightNo].filter(Boolean).join(' / ');
    summary = {
      titleEn: `${a.cityEn} → ${b.cityEn}${q.returnDate ? ' (return)' : ''}`,
      titleAr: `${a.cityAr} ← ${b.cityAr}${q.returnDate ? ' (ذهاب وعودة)' : ''}`,
      subtitleEn: `${offer.airline.nameEn} ${nos}`, subtitleAr: `${offer.airline.nameAr} ${nos}`, date: q.date,
    };
  } else {
    const hotel = findHotel(data.hotelId);
    const room = hotel?.rooms.find((r) => r.id === data.roomId);
    if (!hotel || !room) throw new HttpError(404, 'Room not found', 'NOT_FOUND');
    const q = { cityId: hotel.cityId, ...data.query } as HotelQuery;
    checkHotelQuery(q);
    const s = stayRoom(hotel, room, q);
    const p = applyPricing('hotels', s.base, viewer);
    total = p.price; publicTotal = p.publicPrice;
    const n = nightsBetween(q.checkIn, q.checkOut);
    summary = {
      titleEn: hotel.nameEn, titleAr: hotel.nameAr,
      subtitleEn: `${room.nameEn}, ${n} night${n > 1 ? 's' : ''}, ${q.rooms} room${q.rooms > 1 ? 's' : ''}`,
      subtitleAr: `${room.nameAr}، ${n} ليالٍ، ${q.rooms} غرفة`, date: q.checkIn,
    };
  }

  const ref = newRef();
  if (data.payment === 'wallet') {
    if (!isAgency || !agency) throw new HttpError(403, 'Wallet payment is for agency accounts', 'FORBIDDEN');
    if (agency.status !== 'active') throw new HttpError(403, 'Your agency account is not active yet', 'AGENCY_NOT_ACTIVE');
    if (agency.walletBalance < total) throw new HttpError(402, 'The wallet balance is not enough for this booking', 'INSUFFICIENT_BALANCE');
    agency.walletBalance = Math.round((agency.walletBalance - total) * 100) / 100;
    addTx({ agencyId: agency.id, type: 'booking', amount: -total, note: `Booking ${ref}`, by: viewer!.user.name });
  }

  const booking: Booking = {
    ref, kind: data.kind, userId: viewer?.user.id, agencyId: isAgency ? agency?.id : undefined,
    status: data.payment === 'office' ? 'pending' : 'confirmed', total, publicTotal, summary,
    passengers: data.passengers, contact: data.contact, payment: data.payment, createdAt: new Date().toISOString(),
  };
  db.bookings.unshift(booking);
  res.status(201).json(booking);
});

bookings.get('/', requireRole('admin', 'agency', 'visitor'), (req, res) => {
  const { user } = req.auth!;
  const list = db.bookings.filter((b) =>
    user.role === 'admin' ? true : user.role === 'agency' ? b.agencyId === user.agencyId : b.userId === user.id);
  res.json(list);
});

/** Guests look a booking up by reference and the email used at checkout. */
bookings.get('/track', (req, res) => {
  const { ref, email } = z.object({ ref: z.string().trim().toUpperCase(), email: z.string().trim().toLowerCase() }).parse(req.query);
  const b = db.bookings.find((x) => x.ref === ref && x.contact.email.toLowerCase() === email);
  if (!b) throw new HttpError(404, 'No booking matches that reference and email', 'NOT_FOUND');
  res.json(b);
});

bookings.post('/:ref/cancel', requireRole('admin', 'agency', 'visitor'), (req, res) => {
  const { user } = req.auth!;
  const b = db.bookings.find((x) => x.ref === req.params.ref);
  const owns = b && (user.role === 'admin' || (user.role === 'agency' ? b.agencyId === user.agencyId : b.userId === user.id));
  if (!b || !owns) throw new HttpError(404, 'Booking not found', 'NOT_FOUND');
  if (b.status === 'cancelled') return res.json(b);
  b.status = 'cancelled';
  if (b.payment === 'wallet' && b.agencyId) {
    const ag = db.agencies.get(b.agencyId);
    if (ag) {
      ag.walletBalance = Math.round((ag.walletBalance + b.total) * 100) / 100;
      addTx({ agencyId: ag.id, type: 'refund', amount: b.total, note: `Cancelled ${b.ref}`, by: user.name });
    }
  }
  res.json(b);
});
