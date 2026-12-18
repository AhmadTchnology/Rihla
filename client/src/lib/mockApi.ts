/**
 * Mock API for client-side fallback (Netlify static hosting, demo mode, etc.)
 * Self-contained - no server imports needed.
 */

import type { Airport, HotelCity, FlightQuery, FlightSearch, Leg, HotelSearch, HotelQuery, Amenity, Hotel, Room, ServiceItem } from './types';

// ============================================
// MOCK DATA (copied from server/src/data/*)
// ============================================

const airports: Airport[] = [
  { code: 'BGW', cityEn: 'Baghdad', cityAr: 'بغداد', countryEn: 'Iraq', countryAr: 'العراق', nameEn: 'Baghdad International', lat: 33.26, lon: 44.23, tz: 3 },
  { code: 'EBL', cityEn: 'Erbil', cityAr: 'أربيل', countryEn: 'Iraq', countryAr: 'العراق', nameEn: 'Erbil International', lat: 36.24, lon: 43.96, tz: 3 },
  { code: 'NJF', cityEn: 'Najaf', cityAr: 'النجف', countryEn: 'Iraq', countryAr: 'العراق', nameEn: 'Al Najaf International', lat: 31.99, lon: 44.4, tz: 3 },
  { code: 'BSR', cityEn: 'Basra', cityAr: 'البصرة', countryEn: 'Iraq', countryAr: 'العراق', nameEn: 'Basra International', lat: 30.55, lon: 47.66, tz: 3 },
  { code: 'ISU', cityEn: 'Sulaymaniyah', cityAr: 'السليمانية', countryEn: 'Iraq', countryAr: 'العراق', nameEn: 'Sulaymaniyah International', lat: 35.56, lon: 45.31, tz: 3 },
  { code: 'IST', cityEn: 'Istanbul', cityAr: 'إسطنبول', countryEn: 'Türkiye', countryAr: 'تركيا', nameEn: 'Istanbul Airport', lat: 41.26, lon: 28.74, tz: 3 },
  { code: 'AYT', cityEn: 'Antalya', cityAr: 'أنطاليا', countryEn: 'Türkiye', countryAr: 'تركيا', nameEn: 'Antalya Airport', lat: 36.9, lon: 30.8, tz: 3 },
  { code: 'DXB', cityEn: 'Dubai', cityAr: 'دبي', countryEn: 'UAE', countryAr: 'الإمارات', nameEn: 'Dubai International', lat: 25.25, lon: 55.36, tz: 4 },
  { code: 'DOH', cityEn: 'Doha', cityAr: 'الدوحة', countryEn: 'Qatar', countryAr: 'قطر', nameEn: 'Hamad International', lat: 25.27, lon: 51.61, tz: 3 },
  { code: 'CAI', cityEn: 'Cairo', cityAr: 'القاهرة', countryEn: 'Egypt', countryAr: 'مصر', nameEn: 'Cairo International', lat: 30.11, lon: 31.4, tz: 2 },
  { code: 'AMM', cityEn: 'Amman', cityAr: 'عمّان', countryEn: 'Jordan', countryAr: 'الأردن', nameEn: 'Queen Alia International', lat: 31.72, lon: 35.99, tz: 3 },
  { code: 'BEY', cityEn: 'Beirut', cityAr: 'بيروت', countryEn: 'Lebanon', countryAr: 'لبنان', nameEn: 'Rafic Hariri International', lat: 33.82, lon: 35.49, tz: 2 },
  { code: 'KWI', cityEn: 'Kuwait City', cityAr: 'الكويت', countryEn: 'Kuwait', countryAr: 'الكويت', nameEn: 'Kuwait International', lat: 29.23, lon: 47.97, tz: 3 },
  { code: 'JED', cityEn: 'Jeddah', cityAr: 'جدة', countryEn: 'Saudi Arabia', countryAr: 'السعودية', nameEn: 'King Abdulaziz International', lat: 21.68, lon: 39.16, tz: 3 },
  { code: 'MED', cityEn: 'Madinah', cityAr: 'المدينة المنورة', countryEn: 'Saudi Arabia', countryAr: 'السعودية', nameEn: 'Prince Mohammad bin Abdulaziz', lat: 24.55, lon: 39.7, tz: 3 },
  { code: 'RUH', cityEn: 'Riyadh', cityAr: 'الرياض', countryEn: 'Saudi Arabia', countryAr: 'السعودية', nameEn: 'King Khalid International', lat: 24.96, lon: 46.7, tz: 3 },
  { code: 'TBS', cityEn: 'Tbilisi', cityAr: 'تبليسي', countryEn: 'Georgia', countryAr: 'جورجيا', nameEn: 'Tbilisi International', lat: 41.67, lon: 44.95, tz: 4 },
  { code: 'GYD', cityEn: 'Baku', cityAr: 'باكو', countryEn: 'Azerbaijan', countryAr: 'أذربيجان', nameEn: 'Heydar Aliyev International', lat: 40.47, lon: 50.05, tz: 4 },
  { code: 'KUL', cityEn: 'Kuala Lumpur', cityAr: 'كوالالمبور', countryEn: 'Malaysia', countryAr: 'ماليزيا', nameEn: 'Kuala Lumpur International', lat: 2.74, lon: 101.7, tz: 8 },
  { code: 'LHR', cityEn: 'London', cityAr: 'لندن', countryEn: 'United Kingdom', countryAr: 'بريطانيا', nameEn: 'Heathrow', lat: 51.47, lon: -0.45, tz: 0 },
  { code: 'CDG', cityEn: 'Paris', cityAr: 'باريس', countryEn: 'France', countryAr: 'فرنسا', nameEn: 'Charles de Gaulle', lat: 49.01, lon: 2.55, tz: 1 },
  { code: 'FRA', cityEn: 'Frankfurt', cityAr: 'فرانكفورت', countryEn: 'Germany', countryAr: 'ألمانيا', nameEn: 'Frankfurt Airport', lat: 50.03, lon: 8.57, tz: 1 },
];

const airportByCode = new Map(airports.map((a) => [a.code, a]));
const isIraq = (code: string) => airportByCode.get(code)?.countryEn === 'Iraq';

const hotelCities: HotelCity[] = [
  { id: 'IST', en: 'Istanbul', ar: 'إسطنبول', countryEn: 'Türkiye', countryAr: 'تركيا' },
  { id: 'DXB', en: 'Dubai', ar: 'دبي', countryEn: 'UAE', countryAr: 'الإمارات' },
  { id: 'CAI', en: 'Cairo', ar: 'القاهرة', countryEn: 'Egypt', countryAr: 'مصر' },
  { id: 'AMM', en: 'Amman', ar: 'عمّان', countryEn: 'Jordan', countryAr: 'الأردن' },
  { id: 'BEY', en: 'Beirut', ar: 'بيروت', countryEn: 'Lebanon', countryAr: 'لبنان' },
  { id: 'DOH', en: 'Doha', ar: 'الدوحة', countryEn: 'Qatar', countryAr: 'قطر' },
  { id: 'TBS', en: 'Tbilisi', ar: 'تبليسي', countryEn: 'Georgia', countryAr: 'جورجيا' },
  { id: 'GYD', en: 'Baku', ar: 'باكو', countryEn: 'Azerbaijan', countryAr: 'أذربيجان' },
  { id: 'KUL', en: 'Kuala Lumpur', ar: 'كوالالمبور', countryEn: 'Malaysia', countryAr: 'ماليزيا' },
  { id: 'AYT', en: 'Antalya', ar: 'أنطاليا', countryEn: 'Türkiye', countryAr: 'تركيا' },
  { id: 'NJF', en: 'Najaf', ar: 'النجف', countryEn: 'Iraq', countryAr: 'العراق' },
  { id: 'KRB', en: 'Karbala', ar: 'كربلاء', countryEn: 'Iraq', countryAr: 'العراق' },
  { id: 'MKK', en: 'Makkah', ar: 'مكة المكرمة', countryEn: 'Saudi Arabia', countryAr: 'السعودية' },
  { id: 'MED', en: 'Madinah', ar: 'المدينة المنورة', countryEn: 'Saudi Arabia', countryAr: 'السعودية' },
];

interface HotelSeed {
  id: string;
  cityId: string;
  nameEn: string;
  nameAr: string;
  stars: number;
  areaEn: string;
  areaAr: string;
  nightly: number;
  rating: number;
  reviews: number;
  amenities: Amenity[];
  hue: number;
}

const hotelSeeds: HotelSeed[] = [
  { id: 'ist-1', cityId: 'IST', nameEn: 'Galata Terrace Hotel', nameAr: 'فندق تراس غلطة', stars: 4, areaEn: 'Beyoğlu', areaAr: 'بيوغلو', nightly: 78, rating: 8.7, reviews: 1840, amenities: ['wifi', 'breakfast', 'restaurant', 'shuttle'], hue: 196 },
  { id: 'ist-2', cityId: 'IST', nameEn: 'Taksim Grand Residence', nameAr: 'تقسيم غراند ريزيدنس', stars: 5, areaEn: 'Taksim', areaAr: 'تقسيم', nightly: 124, rating: 9.0, reviews: 2630, amenities: ['wifi', 'pool', 'spa', 'gym', 'breakfast', 'family'], hue: 205 },
  { id: 'dxb-1', cityId: 'DXB', nameEn: 'Marina Skyline Hotel', nameAr: 'فندق مارينا سكاي لاين', stars: 4, areaEn: 'Dubai Marina', areaAr: 'دبي مارينا', nightly: 96, rating: 8.5, reviews: 2210, amenities: ['wifi', 'pool', 'gym', 'parking', 'family'], hue: 188 },
  { id: 'dxb-2', cityId: 'DXB', nameEn: 'Deira Creek Hotel', nameAr: 'فندق خور ديرة', stars: 3, areaEn: 'Deira', areaAr: 'ديرة', nightly: 58, rating: 8.0, reviews: 1320, amenities: ['wifi', 'breakfast', 'parking'], hue: 175 },
  { id: 'cai-1', cityId: 'CAI', nameEn: 'Nile Corniche Hotel', nameAr: 'فندق كورنيش النيل', stars: 4, areaEn: 'Zamalek', areaAr: 'الزمالك', nightly: 62, rating: 8.4, reviews: 1490, amenities: ['wifi', 'pool', 'restaurant', 'breakfast'], hue: 184 },
  { id: 'cai-2', cityId: 'CAI', nameEn: 'Giza Plateau Inn', nameAr: 'نُزل هضبة الجيزة', stars: 3, areaEn: 'Giza', areaAr: 'الجيزة', nightly: 44, rating: 8.1, reviews: 960, amenities: ['wifi', 'breakfast', 'parking'], hue: 200 },
  { id: 'amm-1', cityId: 'AMM', nameEn: 'Abdali Boulevard Hotel', nameAr: 'فندق بوليفارد العبدلي', stars: 4, areaEn: 'Abdali', areaAr: 'العبدلي', nightly: 72, rating: 8.6, reviews: 1170, amenities: ['wifi', 'gym', 'breakfast', 'restaurant'], hue: 192 },
  { id: 'bey-1', cityId: 'BEY', nameEn: 'Hamra Central Hotel', nameAr: 'فندق الحمرا سنترال', stars: 4, areaEn: 'Hamra', areaAr: 'الحمرا', nightly: 88, rating: 8.3, reviews: 980, amenities: ['wifi', 'breakfast', 'gym'], hue: 178 },
  { id: 'doh-1', cityId: 'DOH', nameEn: 'Corniche West Hotel', nameAr: 'فندق كورنيش الغربي', stars: 5, areaEn: 'West Bay', areaAr: 'الخليج الغربي', nightly: 140, rating: 9.1, reviews: 1750, amenities: ['wifi', 'pool', 'spa', 'gym', 'restaurant'], hue: 210 },
  { id: 'tbs-1', cityId: 'TBS', nameEn: 'Old Town Courtyard Hotel', nameAr: 'فندق الفناء القديم', stars: 4, areaEn: 'Old Tbilisi', areaAr: 'تبليسي القديمة', nightly: 65, rating: 9.0, reviews: 1560, amenities: ['wifi', 'breakfast', 'restaurant'], hue: 168 },
  { id: 'gyd-1', cityId: 'GYD', nameEn: 'Seaside Boulevard Hotel', nameAr: 'فندق بوليفارد الساحلي', stars: 4, areaEn: 'Baku Boulevard', areaAr: 'بوليفارد باكو', nightly: 82, rating: 8.7, reviews: 1310, amenities: ['wifi', 'breakfast', 'gym', 'spa'], hue: 186 },
  { id: 'kul-1', cityId: 'KUL', nameEn: 'KLCC Park Hotel', nameAr: 'فندق كي إل سي سي بارك', stars: 5, areaEn: 'KLCC', areaAr: 'كي إل سي سي', nightly: 88, rating: 8.9, reviews: 2480, amenities: ['wifi', 'pool', 'spa', 'gym', 'family'], hue: 190 },
  { id: 'ayt-1', cityId: 'AYT', nameEn: 'Lara Beach Resort', nameAr: 'منتجع شاطئ لارا', stars: 5, areaEn: 'Lara', areaAr: 'لارا', nightly: 110, rating: 8.8, reviews: 2900, amenities: ['wifi', 'pool', 'spa', 'breakfast', 'family', 'shuttle'], hue: 194 },
  { id: 'njf-1', cityId: 'NJF', nameEn: 'Najaf Shrine View Hotel', nameAr: 'فندق إطلالة الحرم - النجف', stars: 4, areaEn: 'Old City', areaAr: 'المدينة القديمة', nightly: 75, rating: 8.5, reviews: 1120, amenities: ['wifi', 'breakfast', 'restaurant', 'family'], hue: 182 },
  { id: 'njf-2', cityId: 'NJF', nameEn: 'Kufa Road Hotel', nameAr: 'فندق طريق الكوفة', stars: 3, areaEn: 'Kufa Road', areaAr: 'طريق الكوفة', nightly: 38, rating: 8.0, reviews: 640, amenities: ['wifi', 'parking', 'breakfast'], hue: 172 },
  { id: 'krb-1', cityId: 'KRB', nameEn: 'Karbala Gate Hotel', nameAr: 'فندق بوابة كربلاء', stars: 4, areaEn: 'City Center', areaAr: 'مركز المدينة', nightly: 68, rating: 8.4, reviews: 870, amenities: ['wifi', 'breakfast', 'restaurant', 'family'], hue: 186 },
  { id: 'krb-2', cityId: 'KRB', nameEn: 'Al-Ameed Residence', nameAr: 'سكن العميد', stars: 3, areaEn: 'Al-Ameed', areaAr: 'العميد', nightly: 35, rating: 7.9, reviews: 410, amenities: ['wifi', 'breakfast'], hue: 176 },
  { id: 'mkk-1', cityId: 'MKK', nameEn: 'Haram Gate Towers', nameAr: 'أبراج باب الحرم', stars: 5, areaEn: 'Ajyad', areaAr: 'أجياد', nightly: 210, rating: 8.9, reviews: 3120, amenities: ['wifi', 'restaurant', 'breakfast', 'family', 'shuttle'], hue: 198 },
  { id: 'mkk-2', cityId: 'MKK', nameEn: 'Ajyad Comfort Hotel', nameAr: 'فندق أجياد كومفورت', stars: 3, areaEn: 'Ajyad', areaAr: 'أجياد', nightly: 85, rating: 7.9, reviews: 1480, amenities: ['wifi', 'breakfast'], hue: 180 },
  { id: 'med-1', cityId: 'MED', nameEn: 'Nabawi Square Hotel', nameAr: 'فندق ساحة النبوي', stars: 4, areaEn: 'Central Area', areaAr: 'المنطقة المركزية', nightly: 120, rating: 8.7, reviews: 2040, amenities: ['wifi', 'restaurant', 'breakfast', 'family'], hue: 192 },
];

const hotels: Hotel[] = hotelSeeds.map((s) => ({
  id: s.id,
  cityId: s.cityId,
  nameEn: s.nameEn,
  nameAr: s.nameAr,
  stars: s.stars,
  areaEn: s.areaEn,
  areaAr: s.areaAr,
  rating: s.rating,
  reviews: s.reviews,
  nightly: s.nightly,
  amenities: s.amenities,
  hue: s.hue,
  images: [],
  rooms: [
    { id: `${s.id}-std`, nameEn: 'Standard room', nameAr: 'غرفة عادية', bedsEn: '1 double bed', bedsAr: 'سرير مزدوج', sleeps: 2, breakfast: false, refundable: false, nightly: s.nightly },
    { id: `${s.id}-dlx`, nameEn: 'Deluxe room', nameAr: 'غرفة ديلوكس', bedsEn: '1 king bed', bedsAr: 'سرير كبير', sleeps: 2, breakfast: true, refundable: true, nightly: Math.round(s.nightly * 1.3) },
    { id: `${s.id}-fam`, nameEn: 'Family suite', nameAr: 'جناح عائلي', bedsEn: '2 double beds', bedsAr: 'سريران مزدوجان', sleeps: 4, breakfast: true, refundable: true, nightly: Math.round(s.nightly * 1.85) },
  ],
}));

const findHotel = (id: string): Hotel | undefined => hotels.find((h) => h.id === id);

const airlines = [
  { code: 'IA', nameEn: 'Iraqi Airways', nameAr: 'الخطوط الجوية العراقية', factor: 1.0, iraqi: true, direct: ['IST', 'DXB', 'AMM', 'CAI', 'BEY', 'DOH', 'KWI', 'FRA', 'LHR', 'JED', 'MED'] },
  { code: 'IF', nameEn: 'Fly Baghdad', nameAr: 'فلاي بغداد', factor: 0.95, iraqi: true, direct: ['IST', 'DXB', 'AMM', 'CAI', 'BEY', 'DOH', 'TBS', 'GYD', 'AYT', 'KWI'] },
  { code: 'FZ', nameEn: 'flydubai', nameAr: 'فلاي دبي', factor: 0.98, hub: 'DXB' },
  { code: 'TK', nameEn: 'Turkish Airlines', nameAr: 'الخطوط الجوية التركية', factor: 1.1, hub: 'IST' },
  { code: 'PC', nameEn: 'Pegasus', nameAr: 'بيغاسوس', factor: 0.92, hub: 'IST' },
  { code: 'QR', nameEn: 'Qatar Airways', nameAr: 'الخطوط القطرية', factor: 1.25, hub: 'DOH' },
  { code: 'EK', nameEn: 'Emirates', nameAr: 'طيران الإمارات', factor: 1.3, hub: 'DXB' },
  { code: 'RJ', nameEn: 'Royal Jordanian', nameAr: 'الملكية الأردنية', factor: 1.05, hub: 'AMM' },
  { code: 'ME', nameEn: 'Middle East Airlines', nameAr: 'طيران الشرق الأوسط', factor: 1.0, hub: 'BEY' },
  { code: 'KU', nameEn: 'Kuwait Airways', nameAr: 'الخطوط الكويتية', factor: 1.02, hub: 'KWI' },
];

const services: Record<string, ServiceItem[]> = {
  groups: [
    { id: 'umrah-1', titleEn: 'Umrah Package 7 Days', titleAr: 'عمرة ٧ أيام', countryEn: 'Saudi Arabia', countryAr: 'السعودية', price: 850, days: 7, includesEn: ['Flights', 'Hotel near Haram', 'Transport', 'Visa', 'Guide'], includesAr: ['الطيران', 'فندق قرب الحرم', 'المواصلات', 'التأشيرة', 'مرشد'] },
    { id: 'umrah-2', titleEn: 'Umrah Package 10 Days', titleAr: 'عمرة ١٠ أيام', countryEn: 'Saudi Arabia', countryAr: 'السعودية', price: 1150, days: 10, includesEn: ['Flights', '5-star Hotel', 'Transport', 'Visa', 'Guide', 'Meals'], includesAr: ['الطيران', 'فندق ٥ نجوم', 'المواصلات', 'التأشيرة', 'مرشد', 'وجبات'] },
    { id: 'turkey-1', titleEn: 'Istanbul & Cappadocia', titleAr: 'إسطنبول وكابادوكيا', countryEn: 'Türkiye', countryAr: 'تركيا', price: 1200, days: 8, includesEn: ['Flights', '4-star Hotels', 'Domestic flight', 'Tours', 'Guide'], includesAr: ['الطيران', 'فنادق ٤ نجوم', 'رحلة داخلية', 'جولات', 'مرشد'] },
    { id: 'dubai-1', titleEn: 'Dubai Family Tour', titleAr: 'دبي للعائلات', countryEn: 'UAE', countryAr: 'الإمارات', price: 950, days: 5, includesEn: ['Flights', 'Hotel', 'Park tickets', 'Desert safari'], includesAr: ['الطيران', 'الفندق', 'تذاكر الحدائق', 'سفاري الصحراء'] },
  ],
  visa: [
    { id: 'visa-schengen', titleEn: 'Schengen Visa', titleAr: 'تأشيرة شنغن', typeEn: 'Tourist', typeAr: 'سياحية', countryEn: 'Europe', countryAr: 'أوروبا', price: 120, days: 15 },
    { id: 'visa-turkey', titleEn: 'Turkey e-Visa', titleAr: 'تأشيرة تركيا الإلكترونية', typeEn: 'Tourist', typeAr: 'سياحية', countryEn: 'Türkiye', countryAr: 'تركيا', price: 50, days: 3 },
    { id: 'visa-uk', titleEn: 'UK Visit Visa', titleAr: 'تأشيرة زيارة بريطانيا', typeEn: 'Tourist', typeAr: 'سياحية', countryEn: 'UK', countryAr: 'بريطانيا', price: 180, days: 21 },
    { id: 'visa-us', titleEn: 'US B1/B2 Visa', titleAr: 'تأشيرة أمريكا سياحة/عمل', typeEn: 'Tourist/Business', typeAr: 'سياحة/عمل', countryEn: 'USA', countryAr: 'أمريكا', price: 200, days: 30 },
  ],
  insurance: [
    { id: 'ins-basic', titleEn: 'Basic Coverage', titleAr: 'تغطية أساسية', priceFrom: 15, coverage: 30000, perEn: 'trip', perAr: 'للرحلة', featuresEn: ['Medical up to $30k', 'Trip cancellation', 'Baggage loss'], featuresAr: ['علاج حتى $٣٠ألف', 'إلغاء الرحلة', 'فقدان الأمتعة'] },
    { id: 'ins-standard', titleEn: 'Standard Plan', titleAr: 'خطة قياسية', priceFrom: 35, coverage: 100000, perEn: 'trip', perAr: 'للرحلة', featuresEn: ['Medical up to $100k', 'Trip cancellation', 'Baggage', 'COVID-19'], featuresAr: ['علاج حتى $١٠٠ألف', 'إلغاء الرحلة', 'الأمتعة', 'كورونا'] },
    { id: 'ins-premium', titleEn: 'Premium Plan', titleAr: 'خطة متميزة', priceFrom: 65, coverage: 500000, perEn: 'trip', perAr: 'للرحلة', featuresEn: ['Medical up to $500k', 'All activities', 'Baggage', 'COVID-19', 'Pre-existing'], featuresAr: ['علاج حتى $٥٠٠ألف', 'كل الأنشطة', 'الأمتعة', 'كورونا', 'أمراض سابقة'] },
    { id: 'ins-schengen', titleEn: 'Schengen Compliant', titleAr: 'متوافقة مع شنغن', priceFrom: 25, coverage: 30000, perEn: 'trip', perAr: 'للرحلة', featuresEn: ['Meets embassy requirements', 'Medical $30k', 'Repatriation'], featuresAr: ['مقبولة للسفارات', 'علاج $٣٠ألف', 'إعادة للجثمان'] },
  ],
  esim: [
    { id: 'esim-turkey', nameEn: 'Türkiye 5GB', nameAr: 'تركيا ٥ جيجا', regionEn: 'Turkey', regionAr: 'تركيا', gb: 5, days: 30, price: 12 },
    { id: 'esim-eu', nameEn: 'Europe 10GB', nameAr: 'أوروبا ١٠ جيجا', regionEn: 'Europe (35+ countries)', regionAr: 'أوروبا (٣٥+ دولة)', gb: 10, days: 30, price: 25 },
    { id: 'esim-asia', nameEn: 'Asia 8GB', nameAr: 'آسيا ٨ جيجا', regionEn: 'Asia (15+ countries)', regionAr: 'آسيا (١٥+ دولة)', gb: 8, days: 30, price: 22 },
    { id: 'esim-global', nameEn: 'Global 20GB', nameAr: 'عالمي ٢٠ جيجا', regionEn: 'Worldwide (100+ countries)', regionAr: 'عالمي (١٠٠+ دولة)', gb: 20, days: 30, price: 55 },
  ],
};

// ============================================
// FLIGHT LOGIC (copied from server/src/lib/flights.ts)
// ============================================

const CABIN_MULT: Record<FlightQuery['cabin'], number> = { economy: 1, premium: 1.6, business: 2.8 };

function km(a: string, b: string): number {
  const p = airportByCode.get(a)!;
  const q = airportByCode.get(b)!;
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(q.lat - p.lat);
  const dLon = toRad(q.lon - p.lon);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(p.lat)) * Math.cos(toRad(q.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

type Mode = 'direct' | 'stop' | null;

function routeMode(al: typeof airlines[0], from: string, to: string): Mode {
  const fi = isIraq(from);
  const ti = isIraq(to);
  if (al.iraqi) {
    if (fi && ti) return 'direct';
    if (fi && al.direct?.includes(to)) return 'direct';
    if (ti && al.direct?.includes(from)) return 'direct';
    return null;
  }
  if (fi && ti) return null;
  if (from === al.hub || to === al.hub) return 'direct';
  return 'stop';
}

function fmt(ms: number): string {
  return new Date(ms).toISOString().slice(0, 16);
}

// Simple PRNG
function rng(seed: string): () => number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = Math.imul(31, h) + seed.charCodeAt(i);
  return () => {
    h = Math.imul(1664525, h) + 1013904223;
    return (h >>> 0) / 0xffffffff;
  };
}

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = Math.imul(31, h) + s.charCodeAt(i);
  return h >>> 0;
}

function makeLeg(al: typeof airlines[0], mode: 'direct' | 'stop', from: string, to: string, date: string, cabin: FlightQuery['cabin'], r: () => number) {
  const a = airportByCode.get(from)!;
  const b = airportByCode.get(to)!;
  const dist = km(from, to);
  let durationMin: number;
  let via: string | undefined;
  if (mode === 'direct') {
    durationMin = Math.round((dist / 780) * 60 + 35);
  } else {
    via = al.hub!;
    const viaDist = km(from, via) + km(via, to);
    durationMin = Math.round((viaDist / 780) * 60 + 70 + 90 + r() * 150);
  }
  const depMin = Math.floor(r() * 288) * 5;
  const base = Date.parse(`${date}T00:00:00Z`) + depMin * 60000;
  const dep = base;
  const arr = base - a.tz * 3600000 + durationMin * 60000 + b.tz * 3600000;

  const days = (Date.parse(`${date}T00:00:00Z`) - Date.now()) / 86400000;
  const demand = days < 3 ? 1.35 : days < 7 ? 1.2 : days < 14 ? 1.08 : days > 60 ? 0.95 : 1;
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  const weekend = dow === 4 || dow === 5 ? 1.06 : 1;
  let fare = (40 + dist * 0.075) * al.factor * (mode === 'direct' ? 1 : 0.9) * CABIN_MULT[cabin] * demand * weekend * (0.92 + r() * 0.16);
  if (isIraq(from) && isIraq(to)) fare = Math.max(fare, 48);

  const leg: Leg = {
    from, to,
    flightNo: `${al.code} ${100 + Math.floor(r() * 880)}`,
    departAt: fmt(dep), arriveAt: fmt(arr),
    durationMin, stops: mode === 'direct' ? 0 : 1, via,
  };
  return { leg, fare };
}

function buildOffers(q: FlightQuery): Array<{ id: string; airline: { code: string; nameEn: string; nameAr: string }; outbound: Leg; inbound?: Leg; fareAdult: number }> {
  const out: Array<{ id: string; airline: { code: string; nameEn: string; nameAr: string }; outbound: Leg; inbound?: Leg; fareAdult: number }> = [];
  for (const al of airlines) {
    const m1 = routeMode(al, q.from, q.to);
    const m2 = q.returnDate ? routeMode(al, q.to, q.from) : m1;
    if (!m1 || !m2) continue;
    const variants = m1 === 'direct' ? 2 : 1;
    for (let v = 0; v < variants; v++) {
      const r = rng(`${al.code}|${q.from}|${q.to}|${q.date}|${q.returnDate ?? ''}|${q.cabin}|${v}`);
      const o = makeLeg(al, m1, q.from, q.to, q.date, q.cabin, r);
      const i = q.returnDate ? makeLeg(al, m2, q.to, q.from, q.returnDate, q.cabin, r) : undefined;
      const fare = o.fare + (i?.fare ?? 0);
      out.push({
        id: `${al.code}${(hash(`${o.leg.flightNo}${o.leg.departAt}${i?.leg.departAt ?? ''}`) % 100000).toString(36)}`,
        airline: { code: al.code, nameEn: al.nameEn, nameAr: al.nameAr },
        outbound: o.leg, inbound: i?.leg, fareAdult: Math.round(fare),
      });
    }
  }
  return out.sort((a, b) => a.fareAdult - b.fareAdult).slice(0, 12);
}

function paxFactor(q: Pick<FlightQuery, 'adults' | 'children' | 'infants'>) {
  return q.adults + q.children * 0.75 + q.infants * 0.1;
}

function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

// ============================================
// HOTEL LOGIC (copied from server/src/lib/hotels.ts)
// ============================================

function nightsBetween(checkIn: string, checkOut: string): number {
  return (Date.parse(checkOut) - Date.parse(checkIn)) / 86400000;
}

function searchHotels(q: HotelQuery) {
  const city = hotelCities.find((c) => c.id === q.cityId);
  const list = hotels
    .filter((h) => h.cityId === q.cityId)
    .map((hotel) => {
      const nights = nightsBetween(q.checkIn, q.checkOut);
      const nightlyBase = hotel.nightly;
      const baseTotal = nightlyBase * nights * q.rooms;
      return { hotel, nightlyBase, baseTotal, nights };
    });
  return { city, list };
}

function stayRoom(_hotel: Hotel, room: Room, q: HotelQuery) {
  const nights = nightsBetween(q.checkIn, q.checkOut);
  const base = room.nightly * nights * q.rooms;
  return { nights, base };
}

// ============================================
// PRICING LOGIC (copied from server/src/lib/pricing.ts)
// ============================================

interface AuthContext { role: 'visitor' | 'agency' | 'admin'; discountPct?: number; }

function applyPricing(_kind: 'flights' | 'hotels', base: number, auth: AuthContext): { price: number; publicPrice: number } {
  if (auth.role === 'agency' && auth.discountPct) {
    const discount = auth.discountPct / 100;
    return { price: Math.round(base * (1 - discount)), publicPrice: Math.round(base) };
  }
  return { price: Math.round(base), publicPrice: Math.round(base) };
}

function isAgencyRate(auth: AuthContext): boolean {
  return auth.role === 'agency' && !!auth.discountPct;
}

const mockAuth: AuthContext = { role: 'visitor', discountPct: 0 };

// ============================================
// MOCK API IMPLEMENTATION
// ============================================

function mockRequest<T>(data: T): Promise<T> {
  return new Promise(resolve => setTimeout(() => resolve(data), 150 + Math.random() * 200));
}

export const mockApi = {
  getAirports: () => mockRequest<Airport[]>(airports),
  getHotelCities: () => mockRequest<HotelCity[]>(hotelCities),

  searchFlights: (params: URLSearchParams) => {
    const q: FlightQuery = {
      from: params.get('from')!,
      to: params.get('to')!,
      date: params.get('date')!,
      returnDate: params.get('ret') || undefined,
      adults: parseInt(params.get('adults') || '1'),
      children: parseInt(params.get('children') || '0'),
      infants: parseInt(params.get('infants') || '0'),
      cabin: (params.get('cabin') as FlightQuery['cabin']) || 'economy',
    };

    const m = paxFactor(q);
    const offers = buildOffers(q).map((o) => {
      const total = applyPricing('flights', o.fareAdult * m, mockAuth);
      const adult = applyPricing('flights', o.fareAdult, mockAuth);
      return {
        id: o.id,
        airline: o.airline,
        outbound: o.outbound,
        inbound: o.inbound,
        perAdult: adult.price,
        price: total.price,
        publicPrice: total.publicPrice,
      };
    });

    const dateStrip = [-3, -2, -1, 0, 1, 2, 3].map((off) => {
      const d = shiftDate(q.date, off);
      if (d < today()) return { date: d, price: null as number | null };
      const rd = q.returnDate ? shiftDate(q.returnDate!, off) : undefined;
      const cheapest = buildOffers({ ...q, date: d, returnDate: rd })[0];
      return { date: d, price: cheapest ? applyPricing('flights', cheapest.fareAdult * m, mockAuth).price : null };
    });

    return mockRequest<FlightSearch>({
      query: q,
      offers,
      dateStrip,
      agencyRate: isAgencyRate(mockAuth),
    });
  },

  searchHotels: (params: URLSearchParams) => {
    const q: HotelQuery = {
      cityId: params.get('cityId')!,
      checkIn: params.get('checkIn')!,
      checkOut: params.get('checkOut')!,
      rooms: parseInt(params.get('rooms') || '1'),
      guests: parseInt(params.get('guests') || '2'),
    };

    const { city, list } = searchHotels(q);
    const result = list.map(({ hotel, nightlyBase, baseTotal, nights }) => {
      const p = applyPricing('hotels', baseTotal, mockAuth);
      const { rooms: _rooms, ...rest } = hotel;
      return { ...rest, nights, nightly: Math.round(p.price / nights / q.rooms), total: p.price, publicTotal: p.publicPrice, nightlyBase };
    });

    return mockRequest<HotelSearch>({
      query: q,
      city: city!,
      nights: nightsBetween(q.checkIn, q.checkOut),
      hotels: result,
      agencyRate: isAgencyRate(mockAuth),
    });
  },

  getHotel: (id: string, params: URLSearchParams) => {
    const hotel = findHotel(id);
    if (!hotel) throw new Error('Hotel not found');

    const q: HotelQuery = {
      cityId: hotel.cityId,
      checkIn: params.get('checkIn')!,
      checkOut: params.get('checkOut')!,
      rooms: parseInt(params.get('rooms') || '1'),
      guests: parseInt(params.get('guests') || '2'),
    };

    const rooms = hotel.rooms.map((r) => {
      const s = stayRoom(hotel, r, q);
      const p = applyPricing('hotels', s.base, mockAuth);
      return { ...r, nights: s.nights, total: p.price, publicTotal: p.publicPrice, nightlyShown: Math.round(p.price / s.nights / q.rooms) };
    });

    return mockRequest({
      query: q,
      hotel: { ...hotel, rooms },
      city: hotelCities.find((c) => c.id === hotel.cityId)!,
      agencyRate: isAgencyRate(mockAuth),
    });
  },

  getHomeContent: () => {
    const d = shiftDate(today(), 21);
    const codes = ['IST', 'DXB', 'TBS', 'CAI', 'AMM', 'KUL', 'BEY', 'GYD'];

    const destinations = codes.map((to) => {
      const o = buildOffers({ from: 'BGW', to, date: d, adults: 1, children: 0, infants: 0, cabin: 'economy' })[0];
      const a = airportByCode.get(to)!;
      return { code: to, cityEn: a.cityEn, cityAr: a.cityAr, countryEn: a.countryEn, countryAr: a.countryAr, from: o ? applyPricing('flights', o.fareAdult, mockAuth).price : null };
    });

    const picks = ['ist-2', 'dxb-1', 'tbs-1', 'njf-1'].map((id) => {
      const h = hotels.find((x) => x.id === id)!;
      const { rooms: _r, ...rest } = h;
      return { ...rest, nightly: applyPricing('hotels', h.nightly, mockAuth).price };
    });

    return mockRequest({ destinations, hotels: picks, date: d });
  },

  getServices: (type: string) => {
    const list = services[type];
    if (!list) throw new Error('Unknown service');
    return mockRequest(list);
  },
};

export function isDemoMode(): boolean {
  return import.meta.env.PROD && !import.meta.env.VITE_API_URL;
}