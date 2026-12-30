export type Role = 'admin' | 'agency' | 'visitor';
export interface User { id: string; email: string; name: string; phone?: string; role: Role; agencyId?: string; createdAt: string }
export type AgencyStatus = 'pending' | 'active' | 'suspended';
export interface Agency { id: string; name: string; licenseNo: string; city: string; phone: string; status: AgencyStatus; discountPct: number; walletBalance: number; createdAt: string; bookings?: number }
export interface Session { user: User | null; agency: Agency | null }

export interface Airport { code: string; cityEn: string; cityAr: string; countryEn: string; countryAr: string; countryCode: string; nameEn: string; major: boolean }
export interface HotelCity { id: string; en: string; ar: string; countryEn: string; countryAr: string }

export interface FlightQuery { from: string; to: string; date: string; returnDate?: string; adults: number; children: number; infants: number }

export interface Segment {
  from: string; fromName: string | null; to: string; toName: string | null;
  departAt: string | null; arriveAt: string | null; durationMinutes: number | null;
  flightNumber: string | null; airline: string | null; airlineCode?: string | null; cabin: string | null; fareClass: string | null;
  aircraft: string | null; baggage: string | null;
}

/** One flight from /api/flights: price is the total for all searched travelers, raise or agency rate included. */
export interface FareLeg {
  id: string; from: string; to: string; date: string;
  airline: string | null; airlineLogo: string | null; flightNos: string[];
  departAt: string | null; arriveAt: string | null; durationMin: number | null;
  stops: number | null; via: string[];
  price: number; publicPrice: number;
  segments: Segment[]; baggage: string | null; seatsLeft: number | null;
  fareName?: string | null; refundable?: boolean | null; requiresNationalId?: boolean; hasFareOptions?: boolean;
}
export interface FareList {
  from: string; to: string; date: string; fetchedAt: string; agencyRate: boolean;
  offers: FareLeg[]; dateStrip: { date: string; price: number | null }[];
}

export type Amenity = 'wifi' | 'pool' | 'breakfast' | 'parking' | 'gym' | 'spa' | 'shuttle' | 'family' | 'restaurant';
export interface HotelQuery { cityId: string; checkIn: string; checkOut: string; rooms: number; guests: number }
export interface HotelBase {
  id: string; cityId: string; nameEn: string; nameAr: string; stars: number; areaEn: string; areaAr: string;
  rating: number; reviews: number; amenities: Amenity[]; hue: number; images: string[];
}
export interface HotelResult extends HotelBase { nights: number; nightly: number; total: number; publicTotal: number }
export interface HotelSearch { query: HotelQuery; city: HotelCity; nights: number; hotels: HotelResult[]; agencyRate: boolean }
export interface RoomPriced {
  id: string; nameEn: string; nameAr: string; bedsEn: string; bedsAr: string; sleeps: number; breakfast: boolean; refundable: boolean;
  nights: number; total: number; publicTotal: number; nightlyShown: number;
}
export interface HotelDetail { query: HotelQuery; hotel: HotelBase & { rooms: RoomPriced[] }; city: HotelCity; agencyRate: boolean }

export interface Passenger { type: 'adult' | 'child' | 'infant'; firstName: string; lastName: string; dob?: string; passport?: string }
export interface Booking {
  ref: string; kind: 'flight' | 'hotel'; status: 'confirmed' | 'ticketed' | 'pending' | 'cancelled'; total: number; publicTotal: number;
  agencyId?: string; userId?: string;
  summary: { titleEn: string; titleAr: string; subtitleEn: string; subtitleAr: string; date: string };
  passengers: Passenger[]; contact: { email: string; phone: string }; payment: string; createdAt: string;
}
export interface WalletTx { id: string; agencyId: string; type: 'topup' | 'booking' | 'refund' | 'adjustment'; amount: number; note: string; by: string; createdAt: string }

export interface ServiceItem {
  id: string;
  titleEn?: string; titleAr?: string;
  countryEn?: string; countryAr?: string;
  nameEn?: string; nameAr?: string;
  regionEn?: string; regionAr?: string;
  typeEn?: string; typeAr?: string;
  price?: number; priceFrom?: number;
  days?: number;
  includesEn?: string[]; includesAr?: string[];
  featuresEn?: string[]; featuresAr?: string[];
  coverage?: number; perEn?: string; perAr?: string;
  gb?: number;
}

export interface Room {
  id: string;
  nameEn: string;
  nameAr: string;
  bedsEn: string;
  bedsAr: string;
  sleeps: number;
  breakfast: boolean;
  refundable: boolean;
  nightly: number;
}

export interface Hotel {
  id: string;
  cityId: string;
  nameEn: string;
  nameAr: string;
  stars: number;
  areaEn: string;
  areaAr: string;
  rating: number;
  reviews: number;
  nightly: number;
  amenities: Amenity[];
  hue: number;
  images: string[];
  rooms: Room[];
}

export type Draft =
  | { kind: 'flight'; query: FlightQuery; outbound: FareLeg; inbound?: FareLeg }
  | { kind: 'hotel'; query: Omit<HotelQuery, 'cityId'>; hotel: HotelBase; room: RoomPriced; cityName: { en: string; ar: string } };

/** A booking as the customer sees it after booking or when tracking it (no wholesale data). */
export interface BookingLegView {
  from: string; to: string; departDate: string; airline: string | null; airlineLogo: string | null; flightNumbers: string[];
  departAt: string | null; arriveAt: string | null; durationMinutes: number | null; stops: number | null; via: string[];
  baggage: string | null; segments: Segment[];
}
export interface BookingView {
  ref: string; status: 'confirmed' | 'ticketed' | 'cancelled'; createdAt: string;
  outbound: BookingLegView; inbound: BookingLegView | null;
  passengers: Array<{ type: 'adult' | 'child' | 'infant'; title: string; firstName: string; lastName: string; dob: string; passport: string; nationality: string }>;
  pax: { adults: number; children: number; infants: number };
  contact: { name: string; email: string; phone: string };
  total: number; currency: string; payment: string; pnrs: string[]; etickets: string[]; needsAttention?: boolean;
}
