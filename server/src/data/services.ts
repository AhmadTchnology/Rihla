export const services = {
  groups: [
    { id: 'g1', titleEn: 'Istanbul and Bursa', titleAr: 'إسطنبول وبورصة', days: 6, from: 'BGW', price: 520, includesEn: ['Flights', 'Hotel with breakfast', 'Airport transfers', 'Guide'], includesAr: ['الطيران', 'فندق مع إفطار', 'نقل من وإلى المطار', 'مرشد'] },
    { id: 'g2', titleEn: 'Georgia: Tbilisi and Batumi', titleAr: 'جورجيا: تبليسي وباتومي', days: 7, from: 'BGW', price: 640, includesEn: ['Flights', 'Hotel with breakfast', 'Day trips', 'Guide'], includesAr: ['الطيران', 'فندق مع إفطار', 'جولات يومية', 'مرشد'] },
    { id: 'g3', titleEn: 'Umrah, 10 nights', titleAr: 'عمرة، 10 ليالٍ', days: 11, from: 'NJF', price: 1280, includesEn: ['Flights', 'Hotels in Makkah and Madinah', 'Visa processing', 'Transport'], includesAr: ['الطيران', 'فنادق في مكة والمدينة', 'إجراءات التأشيرة', 'النقل'] },
    { id: 'g4', titleEn: 'Malaysia and Kuala Lumpur', titleAr: 'ماليزيا وكوالالمبور', days: 8, from: 'BGW', price: 980, includesEn: ['Flights', 'Hotel with breakfast', 'City tour', 'Guide'], includesAr: ['الطيران', 'فندق مع إفطار', 'جولة داخل المدينة', 'مرشد'] },
  ],
  visa: [
    { id: 'v1', countryEn: 'Türkiye', countryAr: 'تركيا', typeEn: 'e-Visa', typeAr: 'تأشيرة إلكترونية', days: '3-5', price: 75 },
    { id: 'v2', countryEn: 'UAE', countryAr: 'الإمارات', typeEn: '30-day tourist', typeAr: 'سياحية 30 يوماً', days: '3-4', price: 130 },
    { id: 'v3', countryEn: 'Georgia', countryAr: 'جورجيا', typeEn: 'e-Visa', typeAr: 'تأشيرة إلكترونية', days: '5-7', price: 60 },
    { id: 'v4', countryEn: 'Malaysia', countryAr: 'ماليزيا', typeEn: 'eVisa', typeAr: 'تأشيرة إلكترونية', days: '5-7', price: 55 },
    { id: 'v5', countryEn: 'Egypt', countryAr: 'مصر', typeEn: 'Tourist', typeAr: 'سياحية', days: '5-10', price: 90 },
    { id: 'v6', countryEn: 'Saudi Arabia', countryAr: 'السعودية', typeEn: 'Umrah', typeAr: 'عمرة', days: '4-6', price: 140 },
  ],
  insurance: [
    { id: 'i1', nameEn: 'Basic', nameAr: 'أساسي', coverage: 30000, priceFrom: 9, perEn: 'per week', perAr: 'للأسبوع', featuresEn: ['Emergency medical', 'Lost baggage'], featuresAr: ['طوارئ طبية', 'فقدان الأمتعة'] },
    { id: 'i2', nameEn: 'Schengen', nameAr: 'شنغن', coverage: 50000, priceFrom: 18, perEn: 'per week', perAr: 'للأسبوع', featuresEn: ['Meets Schengen visa rules', 'Emergency medical', 'Repatriation'], featuresAr: ['يستوفي شروط تأشيرة شنغن', 'طوارئ طبية', 'الإعادة إلى الوطن'] },
    { id: 'i3', nameEn: 'Family', nameAr: 'عائلي', coverage: 100000, priceFrom: 34, perEn: 'per week', perAr: 'للأسبوع', featuresEn: ['Up to 5 travelers', 'Trip cancellation', 'Emergency medical'], featuresAr: ['حتى 5 مسافرين', 'إلغاء الرحلة', 'طوارئ طبية'] },
  ],
  esim: [
    { id: 'e1', regionEn: 'Türkiye', regionAr: 'تركيا', gb: 5, days: 15, price: 11 },
    { id: 'e2', regionEn: 'UAE', regionAr: 'الإمارات', gb: 5, days: 15, price: 14 },
    { id: 'e3', regionEn: 'Europe (30 countries)', regionAr: 'أوروبا (30 دولة)', gb: 10, days: 30, price: 24 },
    { id: 'e4', regionEn: 'Georgia', regionAr: 'جورجيا', gb: 3, days: 7, price: 7 },
    { id: 'e5', regionEn: 'Malaysia', regionAr: 'ماليزيا', gb: 10, days: 30, price: 15 },
  ],
};
