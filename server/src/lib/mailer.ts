import nodemailer, { type Transporter } from 'nodemailer';
import type { BookingRecord, OfferSnapshot } from '../db/bookings';

/**
 * Booking notifications. Two delivery channels, tried in this order:
 *   1. SMTP (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM) - sends the admin and customer emails directly.
 *   2. n8n webhook (N8N_BOOKING_WEBHOOK_URL) - the workflow in /n8n sends the emails.
 * Failures never fail a booking; the retry worker (see lib/jobs.ts) re-sends until the admin copy is delivered.
 */

export interface MailResult { adminSent: boolean; customerSent: boolean; error: string | null }

const ADMIN_TO = () => process.env.ADMIN_NOTIFY_EMAIL ?? '';
const FROM = () => process.env.MAIL_FROM || process.env.SMTP_USER || 'Rihla <no-reply@rihla.local>';

export const emailChannel = (): 'smtp' | 'n8n' | 'none' =>
  process.env.SMTP_HOST ? 'smtp' : process.env.N8N_BOOKING_WEBHOOK_URL ? 'n8n' : 'none';

let transport: Transporter | null = null;
function smtp(): Transporter {
  transport ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : Number(process.env.SMTP_PORT ?? 587) === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? '' } : undefined,
    connectionTimeout: 10_000,
    socketTimeout: 20_000,
  });
  return transport;
}

export const esc = (s: unknown): string =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const usd = (n: number, cur = 'USD') => `${cur} ${Number(n).toFixed(2)}`;
const when = (iso?: string | null) => (iso ? iso.replace('T', ' ').slice(0, 16) : '-');

function flightBlock(o: OfferSnapshot, label: string): string {
  const row = (k: string, v: string) => `<tr><td style="padding:3px 12px 3px 0"><b>${esc(k)}</b></td><td>${v}</td></tr>`;
  return `<h3 style="margin:18px 0 6px">${esc(label)}</h3><table cellpadding="0" cellspacing="0">
    ${row('Route', `${esc(o.from)} → ${esc(o.to)}${o.via?.length ? ` (via ${esc(o.via.join(', '))})` : ''}`)}
    ${row('Date', esc(o.departDate))}
    ${row('Airline', esc(o.airline || '-'))}
    ${row('Flight numbers', esc(o.flightNumbers?.join(', ') || '-'))}
    ${row('Departure', esc(when(o.departAt)))}
    ${row('Arrival', esc(when(o.arriveAt)))}
    ${row('Stops', esc(o.stops ?? '-'))}
    ${row('Baggage', esc(o.baggage || '-'))}
    ${row('Offer ID', esc(o.id))}
  </table>`;
}

function paxRows(b: BookingRecord): string {
  return b.passengers
    .map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.type)}</td><td>${esc(p.title)} ${esc(p.firstName)} ${esc(p.lastName)}</td><td>${esc(p.dob || '-')}</td><td>${esc(p.passport || '-')}</td><td>${esc(p.passportExpiry || '-')}</td><td>${esc(p.nationality || '-')}</td></tr>`)
    .join('');
}

export function renderAdmin(b: BookingRecord): string {
  const o = b.offer;
  const orderNote = `<p><b>Provider order(s):</b> ${esc(b.orderIds.map((id, i) => `${b.providerInfo.providers?.[i] ?? 'shati'} ${id}`).join(', '))}${b.providerInfo.pnrs?.length ? ` · PNR ${esc(b.providerInfo.pnrs.join(', '))}` : ''}</p>`;
  const walletNote = b.walletCharged > 0 ? `<p><b>Paid from agency wallet:</b> ${esc(usd(b.walletCharged, b.currency))} (already deducted).</p>` : '';
  return `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#1f2a37;line-height:1.5">
  <h2 style="margin:0 0 8px">New Rihla booking: booked online</h2>
  <p style="margin:0 0 4px;color:#6b7280">Reference <b>${esc(b.reference)}</b> · ${esc(b.createdAt)}</p>
  <p style="margin:0 0 12px;color:#6b7280">${b.pax.adults} adult · ${b.pax.children} child · ${b.pax.infants} infant · payment: ${esc(b.payment)}</p>
  ${orderNote}${walletNote}
  ${flightBlock(o, o.inbound ? 'Outbound flight' : 'Flight')}
  ${o.inbound ? flightBlock(o.inbound, 'Return flight') : ''}
  <h3 style="margin:18px 0 6px">Pricing</h3>
  <table cellpadding="4" cellspacing="0">
    <tr><td><b>Provider fare (all travelers)</b></td><td>${esc(usd(b.basePrice, b.currency))}</td></tr>
    <tr><td><b>Rihla markup</b></td><td>${esc(b.markupPercent)}%</td></tr>
    <tr><td><b>Public price</b></td><td>${esc(usd(b.publicPrice, b.currency))}</td></tr>
    <tr><td><b>Charged to customer</b></td><td><b>${esc(usd(b.finalPrice, b.currency))}</b></td></tr>
    <tr><td><b>Your margin</b></td><td>${esc(usd(b.finalPrice - b.basePrice, b.currency))}</td></tr>
  </table>
  <h3 style="margin:18px 0 6px">Passengers</h3>
  <table cellpadding="5" cellspacing="0" border="1" style="border-collapse:collapse;border-color:#e5e7eb">
    <tr style="background:#f9fafb"><th>#</th><th>Type</th><th>Name</th><th>DOB</th><th>Passport</th><th>Expiry</th><th>Nationality</th></tr>${paxRows(b)}
  </table>
  <h3 style="margin:18px 0 6px">Contact</h3>
  <p>${esc(b.contact.name)}<br>${esc(b.contact.email)}<br>${esc(b.contact.phone)}</p>
  <p style="margin-top:18px;color:#6b7280;font-size:12px">Collect payment and follow up in the provider panel. The booking is marked as ticketed automatically once the provider issues it.</p>
</body></html>`;
}

export function renderCustomer(b: BookingRecord): string {
  const o = b.offer;
  const leg = (x: OfferSnapshot, label: string) =>
    `<p style="margin:4px 0"><b>${esc(label)}</b> ${esc(x.from)} → ${esc(x.to)} · ${esc(x.departDate)} · ${esc(x.airline || 'Flight')} ${esc(x.flightNumbers?.join(', ') || '')}<br><span style="color:#6b7280">${esc(when(x.departAt))} → ${esc(when(x.arriveAt))}</span></p>`;
  return `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#1f2a37;line-height:1.5">
  <h2 style="margin:0 0 8px">Your Rihla booking is confirmed</h2>
  <p>Reference: <b style="font-size:18px">${esc(b.reference)}</b></p>
  ${leg(o, o.inbound ? 'Outbound' : 'Flight')}${o.inbound ? leg(o.inbound as OfferSnapshot, 'Return') : ''}
  <p><b>Travelers:</b> ${esc(b.passengers.map((p) => `${p.firstName} ${p.lastName}`).join(', '))}</p>
  <p><b>Total:</b> ${esc(usd(b.finalPrice, b.currency))}</p>
  <p>Our team will contact you on ${esc(b.contact.phone)} to arrange payment and issue your e-ticket. You can follow your booking anytime with your reference and this email address.</p>
  <p style="color:#6b7280;font-size:12px">Rihla</p>
</body></html>`;
}

const subjectAdmin = (b: BookingRecord) =>
  `[Rihla] New booking ${b.reference} ${b.offer.from}-${b.offer.to}`;
const subjectCustomer = (b: BookingRecord) => `Rihla booking confirmed: ${b.reference}`;

async function viaWebhook(b: BookingRecord): Promise<MailResult> {
  const url = process.env.N8N_BOOKING_WEBHOOK_URL!;
  const payload = {
    type: 'flight.booking.created',
    reference: b.reference, status: b.status, createdAt: b.createdAt,
    offer: b.offer, passengers: b.passengers, contact: b.contact, passengerCounts: b.pax,
    pricing: { basePrice: b.basePrice, markupPercent: b.markupPercent, publicPrice: b.publicPrice, finalPrice: b.finalPrice, currency: b.currency },
    payment: b.payment, orderIds: b.orderIds,
    adminNotifyEmail: ADMIN_TO(), customerEmail: b.contact.email,
    subjectAdmin: subjectAdmin(b), subjectCustomer: subjectCustomer(b),
    htmlAdmin: renderAdmin(b), htmlCustomer: renderCustomer(b),
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(process.env.N8N_WEBHOOK_SECRET ? { 'x-rihla-secret': process.env.N8N_WEBHOOK_SECRET } : {}) },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Webhook ${res.status}: ${(await res.text().catch(() => '')).slice(0, 300)}`);
  return { adminSent: true, customerSent: true, error: null };
}

async function viaSmtp(b: BookingRecord, sendCustomer: boolean): Promise<MailResult> {
  const to = ADMIN_TO();
  if (!to) throw new Error('ADMIN_NOTIFY_EMAIL is not set');
  const t = smtp();
  await t.sendMail({ from: FROM(), to, replyTo: b.contact.email, subject: subjectAdmin(b), html: renderAdmin(b) });
  let customerSent = false;
  if (sendCustomer) {
    try {
      await t.sendMail({ from: FROM(), to: b.contact.email, subject: subjectCustomer(b), html: renderCustomer(b) });
      customerSent = true;
    } catch (e) {
      console.error('[mail] customer email failed:', e instanceof Error ? e.message : e);
    }
  }
  return { adminSent: true, customerSent, error: null };
}

/** Deliver the admin (and customer) email for a booking. Never throws. */
export async function sendBookingEmails(b: BookingRecord): Promise<MailResult> {
  const channel = emailChannel();
  if (channel === 'none') {
    return { adminSent: false, customerSent: false, error: 'No email channel configured (set SMTP_HOST or N8N_BOOKING_WEBHOOK_URL)' };
  }
  try {
    return channel === 'smtp' ? await viaSmtp(b, !b.customerEmailSentAt) : await viaWebhook(b);
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error(`[mail] ${channel} delivery failed for ${b.reference}:`, error);
    return { adminSent: false, customerSent: false, error };
  }
}

/** Tell the customer their PNR and e-ticket numbers. Best effort. */
export async function sendTicketEmail(b: BookingRecord): Promise<boolean> {
  const info = b.providerInfo;
  const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#1f2a37;line-height:1.5">
  <h2>Your tickets are issued</h2>
  <p>Reference: <b>${esc(b.reference)}</b></p>
  <p>${esc(b.offer.from)} → ${esc(b.offer.to)} · ${esc(b.offer.departDate)}</p>
  ${info.pnrs?.length ? `<p><b>Airline PNR:</b> ${esc(info.pnrs.join(', '))}</p>` : ''}
  ${info.etickets?.length ? `<p><b>E-ticket number(s):</b> ${esc(info.etickets.join(', '))}</p>` : ''}
</body></html>`;
  const subject = `Rihla tickets issued: ${b.reference}`;
  try {
    if (process.env.SMTP_HOST) {
      await smtp().sendMail({ from: FROM(), to: b.contact.email, subject, html });
      return true;
    }
    const url = process.env.N8N_BOOKING_WEBHOOK_URL;
    if (!url) return false;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(process.env.N8N_WEBHOOK_SECRET ? { 'x-rihla-secret': process.env.N8N_WEBHOOK_SECRET } : {}) },
      body: JSON.stringify({
        type: 'rihla.ticket.issued', reference: b.reference, customerEmail: b.contact.email, subjectCustomer: subject, htmlCustomer: html,
        adminNotifyEmail: ADMIN_TO(), subjectAdmin: subject, htmlAdmin: html,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    return res.ok;
  } catch (e) {
    console.error('[mail] ticket email failed:', e instanceof Error ? e.message : e);
    return false;
  }
}

/** Plain operational notice to the admin (cancellations, top-up requests). Best effort. */
export async function sendAdminNotice(subject: string, html: string): Promise<boolean> {
  try {
    const to = ADMIN_TO();
    if (!to) return false;
    if (process.env.SMTP_HOST) {
      await smtp().sendMail({ from: FROM(), to, subject, html });
      return true;
    }
    const url = process.env.N8N_BOOKING_WEBHOOK_URL;
    if (!url) return false;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(process.env.N8N_WEBHOOK_SECRET ? { 'x-rihla-secret': process.env.N8N_WEBHOOK_SECRET } : {}) },
      body: JSON.stringify({ type: 'rihla.admin.notice', adminNotifyEmail: to, subjectAdmin: subject, htmlAdmin: html }),
      signal: AbortSignal.timeout(15_000),
    });
    return res.ok;
  } catch (e) {
    console.error('[mail] admin notice failed:', e instanceof Error ? e.message : e);
    return false;
  }
}
