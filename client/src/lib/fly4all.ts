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
  price: number;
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
}

export async function fetchFly4allFlights(
  p: { from: string; to: string; date: string },
  signal?: AbortSignal,
): Promise<Fly4allResponse> {
  const qs = new URLSearchParams({ from: p.from, to: p.to, date: p.date });
  const res = await fetch(`/api/fly4all/flights?${qs}`, { signal });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `Request failed (${res.status})`);
  }
  return (await res.json()) as Fly4allResponse;
}
