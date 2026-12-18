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

export interface Booking {
  ref: string;
  kind: 'flight' | 'hotel';
  userId?: string;
  agencyId?: string;
  status: 'confirmed' | 'pending' | 'cancelled';
  total: number;
  publicTotal: number;
  summary: { titleEn: string; titleAr: string; subtitleEn: string; subtitleAr: string; date: string };
  passengers: Passenger[];
  contact: { email: string; phone: string };
  payment: string;
  createdAt: string;
}

export interface PricingSettings {
  flightsAdjustPct: number;
  hotelsAdjustPct: number;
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
