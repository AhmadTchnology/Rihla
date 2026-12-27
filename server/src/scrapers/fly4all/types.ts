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
  /** Connection airports (IATA) for itineraries with stops. */
  via: string[];
  /** Fare for ONE adult in `currency`. Multiply by travelers; never show this raw value to customers. */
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

export interface ScrapeResult {
  offers: Fly4allOffer[];
  /** False when the provider had not finished (timeout) - the result may be partial. */
  complete: boolean;
  /** Number of flights the provider says exist (compare with offers.length to spot truncation). */
  totalFlights: number | null;
  /** Optional booking-validity window in minutes (Shati offers expire 15 min after Search). */
  maxAgeMinutes?: number;
}
