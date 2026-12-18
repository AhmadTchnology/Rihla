export interface Airline {
  code: string;
  nameEn: string;
  nameAr: string;
  /** Price multiplier relative to the baseline fare. */
  factor: number;
  iraqi?: boolean;
  /** Foreign hub, used for direct/one-stop routing. */
  hub?: string;
  /** Destinations an Iraqi carrier flies to directly from Iraq. */
  direct?: string[];
}

export const airlines: Airline[] = [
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
