export type Role = 'admin' | 'agency' | 'visitor';

export interface User {
  id: string;
  email: string;
  name: string;
  phone?: string;
  role: Role;
  agencyId?: string;
  passwordHash: string;
  createdAt: string;
}

export type AgencyStatus = 'pending' | 'active' | 'suspended';

export interface Agency {
  id: string;
  name: string;
  licenseNo: string;
  city: string;
  phone: string;
  status: AgencyStatus;
  /** Percentage taken off public prices for this agency. */
  discountPct: number;
  walletBalance: number;
  createdAt: string;
}

export interface WalletTx {
  id: string;
  agencyId: string;
  type: 'topup' | 'booking' | 'refund' | 'adjustment';
  amount: number; // signed, USD
  note: string;
  by: string;
  createdAt: string;
}

export interface Passenger {
  type: 'adult' | 'child' | 'infant';
  firstName: string;
  lastName: string;
  dob?: string;
  passport?: string;
}

/** Booking as shown to customers, agencies and the admin dashboard. */
export interface Booking {
  ref: string;
  kind: 'flight' | 'hotel';
  userId?: string;
  agencyId?: string;
  status: 'confirmed' | 'ticketed' | 'pending' | 'cancelled';
  total: number;
  publicTotal: number;
  summary: { titleEn: string; titleAr: string; subtitleEn: string; subtitleAr: string; date: string };
  passengers: Passenger[];
  contact: { email: string; phone: string };
  payment: string;
  createdAt: string;
}

export interface ServiceRequest {
  id: string;
  service: string;
  name: string;
  phone: string;
  details: string;
  createdAt: string;
}

export interface Viewer {
  user: User;
  agency?: Agency;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: Viewer;
    }
  }
}

export interface PaxCounts { adults: number; children: number; infants: number }

export interface SearchParams {
  /** IATA code, e.g. BGW */
  from: string;
  to: string;
  /** YYYY-MM-DD */
  date: string;
}

export interface Segment {
  from: string; fromName: string | null; to: string; toName: string | null;
  departAt: string | null; arriveAt: string | null; durationMinutes: number | null;
  flightNumber: string | null; airline: string | null; airlineCode: string | null; cabin: string | null; fareClass: string | null;
  aircraft: string | null; baggage: string | null;
}

export type ProviderName = 'shati' | 'safarara';

export interface CancellationRule {
  title?: string; description?: string; origin?: string; destination?: string;
  penalties: Array<{ passengerTypeCode: string; type: 'PERCENTAGE' | 'AMOUNT'; value: number; currency?: string }>;
}

export interface FlightOffer {
  id: string;
  provider: ProviderName;
  /** The provider's own total, sent back unchanged when booking. */
  providerAmount: string;
  providerCurrency: string;
  fareName?: string | null;
  refundable?: boolean | null;
  airline: string | null;
  airlineLogo: string | null;
  flightNumbers: string[];
  from: string;
  to: string;
  departAt: string | null;
  arriveAt: string | null;
  durationMinutes: number | null;
  stops: number;
  via: string[];
  /** Wholesale total in USD for the whole passenger mix. Never show this raw value to customers. */
  price: number;
  currency: string;
  segments: Segment[];
  baggage: string | null;
  seatsLeft: number | null;
}
