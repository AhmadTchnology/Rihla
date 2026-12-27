import { config } from '../config';
import type { BookingRecord, OfferSnapshot } from '../db/fly4allBookings';

const mask = (s: string) => (s.length > 3 ? `${'•'.repeat(s.length - 3)}${s.slice(-3)}` : s);

const publicLeg = (o: OfferSnapshot) => ({
  from: o.from, to: o.to, departDate: o.departDate, airline: o.airline, airlineLogo: o.airlineLogo,
  flightNumbers: o.flightNumbers, departAt: o.departAt, arriveAt: o.arriveAt, durationMinutes: o.durationMinutes,
  stops: o.stops, via: o.via ?? [],
});

/**
 * What a customer (or agency) may see about a booking. Deliberately built field by field: the stored snapshot
 * contains the raw Fly4all fare, which must never reach a customer.
 */
export function publicBooking(b: BookingRecord) {
  return {
    ref: b.reference,
    status: b.status,
    createdAt: b.createdAt,
    outbound: publicLeg(b.offer),
    inbound: b.offer.inbound ? publicLeg(b.offer.inbound as OfferSnapshot) : null,
    passengers: b.passengers.map((p) => ({ type: p.type, title: p.title, firstName: p.firstName, lastName: p.lastName, dob: p.dob, passport: mask(p.passport), nationality: p.nationality })),
    pax: b.pax,
    contact: b.contact,
    total: b.finalPrice,
    currency: b.currency,
    payment: b.payment,
    infantsNotPriced: config.flightProvider !== 'api' && b.pax.infants > 0,
  };
}

/** Everything, including wholesale price and margin. Admin only. */
export function adminBooking(b: BookingRecord) {
  return {
    ...publicBooking(b),
    id: b.id,
    passengers: b.passengers,
    offer: b.offer,
    offerId: b.offerId,
    returnOfferId: b.returnOfferId,
    basePrice: b.basePrice,
    markupPercent: b.markupPercent,
    publicPrice: b.publicPrice,
    finalPrice: b.finalPrice,
    walletCharged: b.walletCharged,
    walletRefunded: b.walletRefunded,
    agencyId: b.agencyId,
    adminEmailSentAt: b.adminEmailSentAt,
    customerEmailSentAt: b.customerEmailSentAt,
    emailAttempts: b.emailAttempts,
    lastEmailError: b.lastEmailError,
    adminNotes: b.adminNotes,
    shatiOrderIds: b.shatiOrderIds,
  };
}
