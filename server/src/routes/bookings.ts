import { Router } from 'express';
import { bookings, toClientBooking } from '../db/bookings';
import { HttpError, limit, requireRole } from '../lib/auth';
import { changeStatus } from '../lib/bookingService';

/**
 * Customer / agency view of flight bookings. Creating bookings and guest lookup live in routes/flights.ts
 * (POST /api/flights/book, GET /api/flights/bookings/:ref).
 */
export const bookingsRouter = Router();

bookingsRouter.get('/', requireRole('admin', 'agency', 'visitor'), async (req, res) => {
  const { user } = req.auth!;
  const rows = user.role === 'admin' ? await bookings.list({ limit: 200 })
    : user.role === 'agency' ? await bookings.list({ agencyId: user.agencyId })
    : await bookings.list({ userId: user.id });
  res.json(rows.map(toClientBooking));
});

bookingsRouter.post('/:ref/cancel', requireRole('admin', 'agency', 'visitor'), limit(10, 60_000, 'booking-cancel'), async (req, res) => {
  const { user, agency } = req.auth!;
  const b = await bookings.byRef(String(req.params.ref));
  const mine = !!b && (user.role === 'admin' || b.userId === user.id || (!!b.agencyId && b.agencyId === agency?.id));
  if (!b || !mine) throw new HttpError(404, 'Booking not found', 'NOT_FOUND');
  const updated = await changeStatus(b.reference, 'cancelled', { name: user.name, admin: user.role === 'admin' });
  res.json(toClientBooking(updated));
});
