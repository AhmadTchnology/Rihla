export interface SearchParams {
  /** IATA code, e.g. BGW */
  from: string;
  /** IATA code, e.g. IST */
  to: string;
  /** YYYY-MM-DD */
  date: string;
}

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
  /** Fly4all results page the offer came from (send users here to book). */
  deepLink: string;
}

export interface CacheEntry {
  from: string;
  to: string;
  date: string;
  fetchedAt: string;
  offers: Fly4allOffer[];
}

export interface CapturedJson {
  url: string;
  status: number;
  body: unknown;
}
