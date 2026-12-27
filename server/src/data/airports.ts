export interface Airport {
  code: string;
  cityEn: string;
  cityAr: string;
  countryEn: string;
  countryAr: string;
  nameEn: string;
  lat: number;
  lon: number;
  tz: number;
}

const A = (
  code: string, cityEn: string, cityAr: string, countryEn: string, countryAr: string,
  nameEn: string, lat: number, lon: number, tz: number,
): Airport => ({ code, cityEn, cityAr, countryEn, countryAr, nameEn, lat, lon, tz });

export const airports: Airport[] = [
  A('BGW', 'Baghdad', 'بغداد', 'Iraq', 'العراق', 'Baghdad International', 33.26, 44.23, 3),
  A('EBL', 'Erbil', 'أربيل', 'Iraq', 'العراق', 'Erbil International', 36.24, 43.96, 3),
  A('NJF', 'Najaf', 'النجف', 'Iraq', 'العراق', 'Al Najaf International', 31.99, 44.4, 3),
  A('BSR', 'Basra', 'البصرة', 'Iraq', 'العراق', 'Basra International', 30.55, 47.66, 3),
  A('ISU', 'Sulaymaniyah', 'السليمانية', 'Iraq', 'العراق', 'Sulaymaniyah International', 35.56, 45.31, 3),
  A('IST', 'Istanbul', 'إسطنبول', 'Türkiye', 'تركيا', 'Istanbul Airport', 41.26, 28.74, 3),
  A('AYT', 'Antalya', 'أنطاليا', 'Türkiye', 'تركيا', 'Antalya Airport', 36.9, 30.8, 3),
  A('SAW', 'Istanbul (Sabiha)', 'إسطنبول (صبيحة)', 'Türkiye', 'تركيا', 'Sabiha Gökçen International', 40.97, 28.75, 3),
  A('DXB', 'Dubai', 'دبي', 'UAE', 'الإمارات', 'Dubai International', 25.25, 55.36, 4),
  A('DOH', 'Doha', 'الدوحة', 'Qatar', 'قطر', 'Hamad International', 25.27, 51.61, 3),
  A('CAI', 'Cairo', 'القاهرة', 'Egypt', 'مصر', 'Cairo International', 30.11, 31.4, 2),
  A('AMM', 'Amman', 'عمّان', 'Jordan', 'الأردن', 'Queen Alia International', 31.72, 35.99, 3),
  A('BEY', 'Beirut', 'بيروت', 'Lebanon', 'لبنان', 'Rafic Hariri International', 33.82, 35.49, 2),
  A('IKA', 'Tehran', 'طهران', 'Iran', 'إيران', 'Imam Khomeini International', 35.42, 51.15, 3.5),
  A('MHD', 'Mashhad', 'مشهد', 'Iran', 'إيران', 'Mashhad International', 36.23, 59.64, 3.5),
  A('SYZ', 'Shiraz', 'شيراز', 'Iran', 'إيران', 'Shiraz International', 29.54, 52.59, 3.5),
  A('IFN', 'Isfahan', 'أصفهان', 'Iran', 'إيران', 'Isfahan International', 32.75, 51.86, 3.5),
  A('KWI', 'Kuwait City', 'الكويت', 'Kuwait', 'الكويت', 'Kuwait International', 29.23, 47.97, 3),
  A('JED', 'Jeddah', 'جدة', 'Saudi Arabia', 'السعودية', 'King Abdulaziz International', 21.68, 39.16, 3),
  A('MED', 'Madinah', 'المدينة المنورة', 'Saudi Arabia', 'السعودية', 'Prince Mohammad bin Abdulaziz', 24.55, 39.7, 3),
  A('RUH', 'Riyadh', 'الرياض', 'Saudi Arabia', 'السعودية', 'King Khalid International', 24.96, 46.7, 3),
  A('TBS', 'Tbilisi', 'تبليسي', 'Georgia', 'جورجيا', 'Tbilisi International', 41.67, 44.95, 4),
  A('GYD', 'Baku', 'باكو', 'Azerbaijan', 'أذربيجان', 'Heydar Aliyev International', 40.47, 50.05, 4),
  A('KUL', 'Kuala Lumpur', 'كوالالمبور', 'Malaysia', 'ماليزيا', 'Kuala Lumpur International', 2.74, 101.7, 8),
  A('LHR', 'London', 'لندن', 'United Kingdom', 'بريطانيا', 'Heathrow', 51.47, -0.45, 0),
  A('CDG', 'Paris', 'باريس', 'France', 'فرنسا', 'Charles de Gaulle', 49.01, 2.55, 1),
  A('FRA', 'Frankfurt', 'فرانكفورت', 'Germany', 'ألمانيا', 'Frankfurt Airport', 50.03, 8.57, 1),
  A('OSL', 'Oslo', 'أوسโล', 'Norway', 'نرويج', 'Oslo Gardermoen', 59.65, 10.62, 1),
  A('WAW', 'Warsaw', 'وارسو', 'Poland', 'بولندا', 'Warsaw Chopin', 52.17, 20.97, 1),
  A('AMS', 'Amsterdam', 'أمستردام', 'Netherlands', 'هولندا', 'Amsterdam Schiphol', 52.31, 4.76, 1),
  A('MAD', 'Madrid', 'م드리ده', 'Spain', 'إسبانيا', 'Adolfo Suárez Madrid–Barajas', 40.47, -3.57, 1),
  A('FCO', 'Rome', 'روما', 'Italy', 'إيطاليا', 'Leonardo da Vinci–Fiumicino', 41.80, 12.24, 1),
  A('BCN', 'Barcelona', 'برشلونة', 'Spain', 'إسبانيا', 'Barcelona–El Prat', 41.29, 2.08, 1),
  A('VIE', 'Vienna', 'فيينا', 'Austria', 'النمسا', 'Vienna International', 48.11, 16.57, 1),
  A('ZRH', 'Zurich', 'زيوريخ', 'Switzerland', 'سويسرا', 'Zurich Airport', 47.45, 8.57, 1),
  A('MCT', 'Muscat', 'موسكات', 'Oman', 'عمان', 'Muscat International', 23.57, 58.27, 1),
  A('LIS', 'Lisbon', ' لشبونة', 'Portugal', 'البرتغال', 'Lisbon Portela', 38.77, -9.13, 0),
  A('HEL', 'Helsinki', 'هلسنكي', 'Finland', 'فنلندا', 'Helsinki Vantaa', 60.32, 24.57, 2),
];

export const airportByCode = new Map(airports.map((a) => [a.code, a]));
export const isIraq = (code: string) => airportByCode.get(code)?.countryEn === 'Iraq';
