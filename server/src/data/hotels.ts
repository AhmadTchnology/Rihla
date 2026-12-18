export interface HotelCity {
  id: string;
  en: string;
  ar: string;
  countryEn: string;
  countryAr: string;
}

export const hotelCities: HotelCity[] = [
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

export type Amenity = 'wifi' | 'pool' | 'breakfast' | 'parking' | 'gym' | 'spa' | 'shuttle' | 'family' | 'restaurant';

export interface Room {
  id: string;
  nameEn: string;
  nameAr: string;
  bedsEn: string;
  bedsAr: string;
  sleeps: number;
  breakfast: boolean;
  refundable: boolean;
  /** Base price per night in USD, before pricing rules. */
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
  /** Hue used for the placeholder artwork. Replace with real photos via `images`. */
  hue: number;
  images: string[];
  rooms: Room[];
}

type Seed = [string, string, string, string, number, string, string, number, number, number, Amenity[], number];

const seeds: Seed[] = [
  ['ist-1', 'IST', 'Galata Terrace Hotel', 'فندق تراس غلطة', 4, 'Beyoğlu', 'بيوغلو', 78, 8.7, 1840, ['wifi', 'breakfast', 'restaurant', 'shuttle'], 196],
  ['ist-2', 'IST', 'Taksim Grand Residence', 'تقسيم غراند ريزيدنس', 5, 'Taksim', 'تقسيم', 124, 9.0, 2630, ['wifi', 'pool', 'spa', 'gym', 'breakfast', 'family'], 205],
  ['dxb-1', 'DXB', 'Marina Skyline Hotel', 'فندق مارينا سكاي لاين', 4, 'Dubai Marina', 'دبي مارينا', 96, 8.5, 2210, ['wifi', 'pool', 'gym', 'parking', 'family'], 188],
  ['dxb-2', 'DXB', 'Deira Creek Hotel', 'فندق خور ديرة', 3, 'Deira', 'ديرة', 58, 8.0, 1320, ['wifi', 'breakfast', 'parking'], 175],
  ['cai-1', 'CAI', 'Nile Corniche Hotel', 'فندق كورنيش النيل', 4, 'Zamalek', 'الزمالك', 62, 8.4, 1490, ['wifi', 'pool', 'restaurant', 'breakfast'], 184],
  ['cai-2', 'CAI', 'Giza Plateau Inn', 'نُزل هضبة الجيزة', 3, 'Giza', 'الجيزة', 44, 8.1, 960, ['wifi', 'breakfast', 'parking'], 200],
  ['amm-1', 'AMM', 'Abdali Boulevard Hotel', 'فندق بوليفارد العبدلي', 4, 'Abdali', 'العبدلي', 72, 8.6, 1170, ['wifi', 'gym', 'breakfast', 'restaurant'], 192],
  ['bey-1', 'BEY', 'Hamra Central Hotel', 'فندق الحمرا سنترال', 4, 'Hamra', 'الحمرا', 88, 8.3, 980, ['wifi', 'breakfast', 'gym'], 178],
  ['doh-1', 'DOH', 'Corniche West Hotel', 'فندق كورنيش الغربي', 5, 'West Bay', 'الخليج الغربي', 140, 9.1, 1750, ['wifi', 'pool', 'spa', 'gym', 'restaurant'], 210],
  ['tbs-1', 'TBS', 'Old Town Courtyard Hotel', 'فندق الفناء القديم', 4, 'Old Tbilisi', 'تبليسي القديمة', 65, 9.0, 1560, ['wifi', 'breakfast', 'restaurant'], 168],
  ['gyd-1', 'GYD', 'Seaside Boulevard Hotel', 'فندق بوليفارد الساحلي', 4, 'Baku Boulevard', 'بوليفارد باكو', 82, 8.7, 1310, ['wifi', 'breakfast', 'gym', 'spa'], 186],
  ['kul-1', 'KUL', 'KLCC Park Hotel', 'فندق كي إل سي سي بارك', 5, 'KLCC', 'كي إل سي سي', 88, 8.9, 2480, ['wifi', 'pool', 'spa', 'gym', 'family'], 190],
  ['ayt-1', 'AYT', 'Lara Beach Resort', 'منتجع شاطئ لارا', 5, 'Lara', 'لارا', 110, 8.8, 2900, ['wifi', 'pool', 'spa', 'breakfast', 'family', 'shuttle'], 194],
  ['njf-1', 'NJF', 'Najaf Shrine View Hotel', 'فندق إطلالة الحرم - النجف', 4, 'Old City', 'المدينة القديمة', 75, 8.5, 1120, ['wifi', 'breakfast', 'restaurant', 'family'], 182],
  ['njf-2', 'NJF', 'Kufa Road Hotel', 'فندق طريق الكوفة', 3, 'Kufa Road', 'طريق الكوفة', 38, 8.0, 640, ['wifi', 'parking', 'breakfast'], 172],
  ['krb-1', 'KRB', 'Karbala Gate Hotel', 'فندق بوابة كربلاء', 4, 'City Center', 'مركز المدينة', 68, 8.4, 870, ['wifi', 'breakfast', 'restaurant', 'family'], 186],
  ['krb-2', 'KRB', 'Al-Ameed Residence', 'سكن العميد', 3, 'Al-Ameed', 'العميد', 35, 7.9, 410, ['wifi', 'breakfast'], 176],
  ['mkk-1', 'MKK', 'Haram Gate Towers', 'أبراج باب الحرم', 5, 'Ajyad', 'أجياد', 210, 8.9, 3120, ['wifi', 'restaurant', 'breakfast', 'family', 'shuttle'], 198],
  ['mkk-2', 'MKK', 'Ajyad Comfort Hotel', 'فندق أجياد كومفورت', 3, 'Ajyad', 'أجياد', 85, 7.9, 1480, ['wifi', 'breakfast'], 180],
  ['med-1', 'MED', 'Nabawi Square Hotel', 'فندق ساحة النبوي', 4, 'Central Area', 'المنطقة المركزية', 120, 8.7, 2040, ['wifi', 'restaurant', 'breakfast', 'family'], 192],
];

export const hotels: Hotel[] = seeds.map(([id, cityId, nameEn, nameAr, stars, areaEn, areaAr, nightly, rating, reviews, amenities, hue]) => ({
  id, cityId, nameEn, nameAr, stars, areaEn, areaAr, rating, reviews, nightly, amenities, hue,
  images: [],
  rooms: [
    { id: `${id}-std`, nameEn: 'Standard room', nameAr: 'غرفة عادية', bedsEn: '1 double bed', bedsAr: 'سرير مزدوج', sleeps: 2, breakfast: false, refundable: false, nightly },
    { id: `${id}-dlx`, nameEn: 'Deluxe room', nameAr: 'غرفة ديلوكس', bedsEn: '1 king bed', bedsAr: 'سرير كبير', sleeps: 2, breakfast: true, refundable: true, nightly: Math.round(nightly * 1.3) },
    { id: `${id}-fam`, nameEn: 'Family suite', nameAr: 'جناح عائلي', bedsEn: '2 double beds', bedsAr: 'سريران مزدوجان', sleeps: 4, breakfast: true, refundable: true, nightly: Math.round(nightly * 1.85) },
  ],
}));
