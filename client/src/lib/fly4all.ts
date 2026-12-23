export interface Fly4allOffer {
  id: string;
  airline: string | null;
  airlineLogo: string | null;
  flightNumbers: string[];
  from: string;
  to: string;
  departAt: string | null;
  arriveAt: string | null;
  durationMinutes: number | null;
  stops: number | null;
  price: number; // final (markup applied server-side) — never base price
  currency: string;
  deepLink: string;
}

export interface Fly4allResponse {
  source: 'fly4all';
  stale: boolean;
  from: string;
  to: string;
  date: string;
  fetchedAt: string;
  count: number;
  offers: Fly4allOffer[];
  dateStrip?: { date: string; price: number | null }[];
}

export async function fetchFly4allFlights(
  p: { from: string; to: string; date: string },
  signal?: AbortSignal,
): Promise<Fly4allResponse> {
  const qs = new URLSearchParams({ from: p.from, to: p.to, date: p.date });
  const res = await fetch(`/api/fly4all/flights?${qs}`, { signal, credentials: 'include' });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string; hint?: string };
    const msg = body.error === 'not_cached'
      ? 'No cached flights for this route/date yet.'
      : (body.error ?? `Request failed (${res.status})`);
    throw new Error(msg);
  }
  return (await res.json()) as Fly4allResponse;
}

export interface Fly4allBookingResult {
  booking: {
    reference: string;
    status: string;
    finalPrice: number;
    currency: string;
    createdAt: string;
  };
  email: { customerSent: boolean; adminSent: boolean };
}

export async function bookFly4allOffer(input: {
  offerId: string;
  passengers: Array<{ title: string; firstName: string; lastName: string; dob?: string; passport?: string; nationality?: string }>;
  contact: { name: string; email: string; phone: string };
  payment: string;
}): Promise<Fly4allBookingResult> {
  const res = await fetch('/api/fly4all/book', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const body = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) throw new Error(body.error || `Booking failed (${res.status})`);
  return body as Fly4allBookingResult;
}

export async function getFly4allBooking(ref: string) {
  const res = await fetch(`/api/fly4all/bookings/${encodeURIComponent(ref)}`, { credentials: 'include' });
  const body = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) throw new Error(body.error || `Not found (${res.status})`);
  return body;
}
