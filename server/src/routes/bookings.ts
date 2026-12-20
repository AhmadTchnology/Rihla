import { Router } from 'express';
import { z } from 'zod';
import { HttpError, requireRole } from '../lib/auth';
import { addTx, db } from '../store';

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

const body = z.object({
  kind: z.enum(['flight', 'hotel']),
  passengers: z.array(passenger).min(1).max(60),
  contact, payment,
}).passthrough();

bookings.post('/', (req, res) => {
  const data = body.parse(req.body);
  if (data.kind === 'hotel') {
    // Hotels have no data source yet (Fly4all marks them "Soon").
    throw new HttpError(410, 'Hotel bookings are coming soon.', 'HOTELS_COMING_SOON');
  }
  // Flight bookings move to the Fly4all offer store (Postgres) - see fly4all.ts.
  throw new HttpError(503, 'Flight booking is being connected to live fares. Please try again soon.', 'FLIGHTS_COMING_SOON');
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

// Passenger/contact/payment schemas stay exported for the Fly4all booking flow.
export { passenger, contact, payment };
