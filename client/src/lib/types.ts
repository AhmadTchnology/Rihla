export type Role = 'admin' | 'agency' | 'visitor';
export interface User { id: string; email: string; name: string; phone?: string; role: Role; agencyId?: string; createdAt: string }
export type AgencyStatus = 'pending' | 'active' | 'suspended';
export interface Agency { id: string; name: string; licenseNo: string; city: string; phone: string; status: AgencyStatus; discountPct: number; walletBalance: number; createdAt: string; bookings?: number }
export interface Session { user: User | null; agency: Agency | null }

export interface Airport { code: string; cityEn: string; cityAr: string; countryEn: string; countryAr: string; nameEn: string; lat: number; lon: number; tz: number }
export interface HotelCity { id: string; en: string; ar: string; countryEn: string; countryAr: string }

export type Cabin = 'economy' | 'premium' | 'business';
export interface FlightQuery { from: string; to: string; date: string; returnDate?: string; adults: number; children: number; infants: number; cabin: Cabin }
export interface Leg { from: string; to: string; flightNo: string; departAt: string; arriveAt: string; durationMin: number; stops: number; via?: string }
export interface FlightOffer {
  id: string; airline: { code: string; nameEn: string; nameAr: string };
  outbound: Leg; inbound?: Leg; perAdult: number; price: number; publicPrice: number;
  currency?: string; deepLink?: string; source?: 'fly4all';
}
export interface FlightSearch { query: FlightQuery; offers: FlightOffer[]; dateStrip: { date: string; price: number | null }[]; agencyRate: boolean }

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
  ref: string; kind: 'flight' | 'hotel'; status: 'confirmed' | 'pending' | 'cancelled'; total: number; publicTotal: number;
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
  | { kind: 'flight'; query: FlightQuery; offer: FlightOffer }
  | { kind: 'hotel'; query: Omit<HotelQuery, 'cityId'>; hotel: HotelBase; room: RoomPriced; cityName: { en: string; ar: string } };
