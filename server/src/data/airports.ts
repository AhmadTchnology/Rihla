import world from './worldAirports.json';

export interface Airport {
  code: string;
  cityEn: string;
  cityAr: string;
  countryEn: string;
  countryAr: string;
  countryCode: string;
  nameEn: string;
  /** Large or hand-picked airport: listed first. */
  major: boolean;
}

const enNames = new Intl.DisplayNames(['en'], { type: 'region' });
const arNames = new Intl.DisplayNames(['ar'], { type: 'region' });

/** Arabic city names for common destinations; other cities show their Latin name. */
const AR = Object.fromEntries(('LHR:لندن LGW:لندن STN:لندن CDG:باريس ORY:باريس FRA:فرانكفورت MUC:ميونخ BER:برلين DUS:دوسلدورف HAM:هامبورغ AMS:أمستردام BRU:بروكسل VIE:فيينا ZRH:زيورخ GVA:جنيف FCO:روما MXP:ميلانو '
  + 'VCE:البندقية MAD:مدريد BCN:برشلونة LIS:لشبونة ATH:أثينا LCA:لارنكا ARN:ستوكهولم CPH:كوبنهاغن OSL:أوسلو HEL:هلسنكي WAW:وارسو PRG:براغ BUD:بودابست OTP:بوخارست SOF:صوفيا BEG:بلغراد SVO:موسكو DME:موسكو VKO:موسكو LED:سانت_بطرسبرغ '
  + 'MSQ:مينسك KBP:كييف TBS:تبليسي BUS:باتومي EVN:يريفان GYD:باكو TAS:طشقند ALA:ألماتي DUB:دبلن MAN:مانشستر BHX:برمنغهام ESB:أنقرة ADB:إزمير TZX:طرابزون GZT:غازي_عنتاب ADA:أضنة DLM:دالامان BJV:بودروم '
  + 'SAW:إسطنبول AUH:أبوظبي SHJ:الشارقة DWC:دبي RKT:رأس_الخيمة MCT:مسقط SLL:صلالة BAH:المنامة KWI:الكويت RUH:الرياض JED:جدة DMM:الدمام MED:المدينة_المنورة TIF:الطائف AHB:أبها SAH:صنعاء ADE:عدن '
  + 'DAM:دمشق ALP:حلب LTK:اللاذقية AQJ:العقبة TLV:تل_أبيب HBE:الإسكندرية HRG:الغردقة SSH:شرم_الشيخ LXR:الأقصر ASW:أسوان SPX:القاهرة KRT:الخرطوم PZU:بورتسودان TIP:طرابلس MJI:طرابلس BEN:بنغازي TUN:تونس ALG:الجزائر ORN:وهران '
  + 'CMN:الدار_البيضاء RAK:مراكش RBA:الرباط TNG:طنجة NKC:نواكشوط ADD:أديس_أبابا NBO:نيروبي JIB:جيبوتي MGQ:مقديشو JNB:جوهانسبرغ CPT:كيب_تاون LOS:لاغوس DSS:داكار '
  + 'THR:طهران MHD:مشهد SYZ:شيراز IFN:أصفهان TBZ:تبريز AWZ:الأهواز KIH:كيش GSM:قشم BND:بندر_عباس ABD:آبادان KSH:كرمانشاه RAS:رشت '
  + 'KBL:كابول ISB:إسلام_آباد KHI:كراتشي LHE:لاهور DEL:نيودلهي BOM:مومباي MAA:تشيناي BLR:بنغالور HYD:حيدر_آباد COK:كوتشي DAC:دكا CMB:كولومبو MLE:ماليه KTM:كاتماندو '
  + 'BKK:بانكوك DMK:بانكوك HKT:بوكيت KUL:كوالالمبور SIN:سنغافورة CGK:جاكرتا DPS:بالي MNL:مانيلا SGN:مدينة_هو_تشي_منه HAN:هانوي HKG:هونغ_كونغ PEK:بكين PKX:بكين PVG:شنغهاي CAN:قوانغتشو URC:أورومتشي ICN:سيول NRT:طوكيو HND:طوكيو KIX:أوساكا '
  + 'SYD:سيدني MEL:ملبورن AKL:أوكلاند JFK:نيويورك EWR:نيويورك IAD:واشنطن ORD:شيكاغو LAX:لوس_أنجلوس SFO:سان_فرانسيسكو DTW:ديترويت IAH:هيوستن MIA:ميامي YYZ:تورونتو YUL:مونتريال GRU:ساو_باولو EZE:بوينس_آيرس MEX:مكسيكو')
  .split(' ').map((x) => x.split(':')).map(([code, name]) => [code, name.replace(/_/g, ' ')]));

const A = (
  code: string, cityEn: string, cityAr: string, _countryEn: string, _countryAr: string,
  nameEn: string, _lat: number, _lon: number, _tz: number,
) => ({ code, cityEn, cityAr, nameEn });

const curated = [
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
];

const byCode = new Map(curated.map((a) => [a.code, a]));
const rows = world as Array<[string, string, string, string, number]>;

/** Every airport with scheduled service. Hand-written entries above override the dataset's names. */
export const airports: Airport[] = rows.map(([code, city, cc, name, large]) => {
  const own = byCode.get(code);
  return {
    code,
    cityEn: own?.cityEn ?? city,
    cityAr: own?.cityAr ?? AR[code] ?? city,
    nameEn: own?.nameEn ?? name,
    countryCode: cc,
    countryEn: enNames.of(cc) ?? cc,
    countryAr: arNames.of(cc) ?? cc,
    major: !!own || !!AR[code] || large === 1,
  };
});
// City codes we sell that are not airports with scheduled rows of their own (for example THR or a new airport).
for (const own of curated) {
  if (!airports.some((a) => a.code === own.code)) {
    const like = airports.find((a) => a.countryCode === 'IQ')!;
    airports.push({ ...like, ...own, major: true });
    console.warn(`[airports] ${own.code} is not in the dataset`);
  }
}

export const airportByCode = new Map(airports.map((a) => [a.code, a]));
export const isIraq = (code: string) => airportByCode.get(code)?.countryEn === 'Iraq';
