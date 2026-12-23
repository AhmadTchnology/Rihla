import type { Fly4allOffer } from '../scrapers/fly4all/types';

type Passenger = { title: string; firstName: string; lastName: string; dob?: string; passport?: string; nationality?: string };
type Contact = { name: string; email: string; phone: string };

export interface BookingEmailInput {
  reference: string;
  status: string;
  createdAt: string | Date;
  offer: Fly4allOffer & { departDate?: string };
  passengers: Passenger[];
  contact: Contact;
  basePrice: number;
  markupPercent: number;
  finalPrice: number;
  currency: string;
  payment: string;
}

function fmtMoney(n: number, currency: string) {
  return `${currency} ${Number(n).toFixed(2)}`;
}

function esc(s: unknown) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function renderAdmin(input: BookingEmailInput) {
  const o = input.offer;
  const pax = input.passengers
    .map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.title)} ${esc(p.firstName)} ${esc(p.lastName)}</td><td>${esc(p.dob || '-')}</td><td>${esc(p.passport || '-')}</td><td>${esc(p.nationality || '-')}</td></tr>`)
    .join('');
  return `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#1f2a37;line-height:1.5">
  <h2 style="margin:0 0 8px">New Fly4all booking — manual ticketing required</h2>
  <p style="margin:0 0 16px;color:#6b7280">Reference <b>${esc(input.reference)}</b> · ${esc(String(input.createdAt))}</p>
  <h3>Flight (book this manually on Fly4all)</h3>
  <table cellpadding="6" cellspacing="0" style="border-collapse:collapse">
    <tr><td><b>Route</b></td><td>${esc(o.from)} → ${esc(o.to)}</td></tr>
    <tr><td><b>Date</b></td><td>${esc((o as any).departDate || (o.departAt || '').slice(0, 10) || '-')}</td></tr>
    <tr><td><b>Airline</b></td><td>${esc(o.airline || '-')}</td></tr>
    <tr><td><b>Flight numbers</b></td><td>${esc((o.flightNumbers || []).join(', ') || '-')}</td></tr>
    <tr><td><b>Departure</b></td><td>${esc(o.departAt || '-')}</td></tr>
    <tr><td><b>Arrival</b></td><td>${esc(o.arriveAt || '-')}</td></tr>
    <tr><td><b>Stops</b></td><td>${esc(o.stops ?? '-')}</td></tr>
    <tr><td><b>Fly4all deep link</b></td><td><a href="${esc(o.deepLink)}">${esc(o.deepLink)}</a></td></tr>
    <tr><td><b>Offer ID</b></td><td>${esc(o.id)}</td></tr>
  </table>
  <h3>Pricing</h3>
  <table cellpadding="6" cellspacing="0" style="border-collapse:collapse">
    <tr><td><b>Base price (Fly4all, raw)</b></td><td>${esc(fmtMoney(input.basePrice, input.currency))}</td></tr>
    <tr><td><b>Markup applied</b></td><td>${esc(String(input.markupPercent))}%</td></tr>
    <tr><td><b>Final customer price</b></td><td><b>${esc(fmtMoney(input.finalPrice, input.currency))}</b></td></tr>
    <tr><td><b>Payment method</b></td><td>${esc(input.payment)}</td></tr>
  </table>
  <h3>Passengers</h3>
  <table cellpadding="6" cellspacing="0" border="1" style="border-collapse:collapse;border-color:#e5e7eb">
    <tr style="background:#f9fafb"><th>#</th><th>Name</th><th>DOB</th><th>Passport</th><th>Nationality</th></tr>${pax}
  </table>
  <h3>Contact</h3>
  <table cellpadding="6" cellspacing="0" style="border-collapse:collapse">
    <tr><td><b>Name</b></td><td>${esc(input.contact.name)}</td></tr>
    <tr><td><b>Email</b></td><td>${esc(input.contact.email)}</td></tr>
    <tr><td><b>Phone</b></td><td>${esc(input.contact.phone)}</td></tr>
  </table>
  <p style="margin-top:18px;color:#6b7280;font-size:12px">Action: book this itinerary manually on Fly4all using the details above, then mark the booking as ticketed in the Rihla admin.</p>
</body></html>`;
}

function renderCustomer(input: BookingEmailInput) {
  const o = input.offer;
  return `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#1f2a37;line-height:1.5">
  <h2 style="margin:0 0 8px">Your Rihla booking is confirmed</h2>
  <p>Reference: <b>${esc(input.reference)}</b></p>
  <p>${esc(o.from)} → ${esc(o.to)} · ${esc((o as any).departDate || (o.departAt || '').slice(0, 10) || '')} · ${esc(o.airline || 'Flight')}</p>
  <p><b>Total:</b> ${esc(fmtMoney(input.finalPrice, input.currency))}</p>
  <p>We’ll issue your ticket and contact you if we need anything else.</p>
  <p style="color:#6b7280;font-size:12px">Rihla</p>
</body></html>`;
}

/**
 * Sends booking notification to an n8n webhook. The n8n workflow is responsible
 * for emailing the admin (manual booking) and the customer (confirmation).
 * We never fail the booking if the webhook fails.
 */
export async function sendBookingEmails(input: BookingEmailInput): Promise<{ adminSent: boolean; customerSent: boolean; error: string | null }> {
  const url = process.env.N8N_BOOKING_WEBHOOK_URL;
  if (!url) {
    return { adminSent: false, customerSent: false, error: 'N8N_BOOKING_WEBHOOK_URL not configured' };
  }

  const payload = {
    type: 'fly4all.booking.created',
    reference: input.reference,
    status: input.status,
    createdAt: input.createdAt,
    offer: input.offer,
    passengers: input.passengers,
    contact: input.contact,
    pricing: {
      basePrice: input.basePrice,
      markupPercent: input.markupPercent,
      finalPrice: input.finalPrice,
      currency: input.currency,
    },
    payment: input.payment,
    // Convenience fields for the n8n workflow / email nodes
    adminNotifyEmail: process.env.ADMIN_NOTIFY_EMAIL || '',
    customerEmail: input.contact.email,
    subjectAdmin: `[Rihla] Manual booking required ${input.reference} ${input.offer.from}-${input.offer.to}`,
    subjectCustomer: `Rihla booking confirmed — ${input.reference}`,
    htmlAdmin: renderAdmin(input),
    htmlCustomer: renderCustomer(input),
  };

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(process.env.N8N_WEBHOOK_SECRET ? { 'x-rihla-secret': process.env.N8N_WEBHOOK_SECRET } : {}),
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });
    const text = await res.text().catch(() => '');
    if (!res.ok) {
      const msg = `Webhook ${res.status}: ${text.slice(0, 300)}`;
      console.error('[mail] n8n webhook failed:', msg);
      return { adminSent: false, customerSent: false, error: msg };
    }
    // Webhook accepted -> n8n workflow handles actual email delivery.
    return { adminSent: true, customerSent: true, error: null };
  } catch (e: any) {
    const msg = e?.message || String(e);
    console.error('[mail] n8n webhook error:', msg);
    return { adminSent: false, customerSent: false, error: msg };
  }
}
