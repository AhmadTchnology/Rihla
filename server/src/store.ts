import { randomUUID } from 'crypto';
import type { Agency, Booking, PricingSettings, ServiceRequest, WalletTx } from './types';

/**
 * In-memory store for everything except users.
 * Replace each collection with Postgres queries once the API/data is ready;
 * the target tables are already defined in db/schema.sql.
 */
export const AGENCY_IDS = {
  baghdadWings: '6c1e3a0e-5a59-4f0a-9f3f-0a1b2c3d4e01',
  alFurat: '6c1e3a0e-5a59-4f0a-9f3f-0a1b2c3d4e02',
  erbilHorizon: '6c1e3a0e-5a59-4f0a-9f3f-0a1b2c3d4e03',
};

const day = 86400000;
const ago = (d: number) => new Date(Date.now() - d * day).toISOString();

export const db = {
  settings: { flightsAdjustPct: 0, hotelsAdjustPct: 0 } as PricingSettings,
  agencies: new Map<string, Agency>(),
  txs: [] as WalletTx[],
  bookings: [] as Booking[],
  requests: [] as ServiceRequest[],
};

function seedAgency(a: Omit<Agency, 'createdAt'>, createdDaysAgo: number) {
  db.agencies.set(a.id, { ...a, createdAt: ago(createdDaysAgo) });
}

seedAgency({ id: AGENCY_IDS.baghdadWings, name: 'Baghdad Wings Travel', licenseNo: 'TR-2291', city: 'Baghdad', phone: '+964 770 000 1122', status: 'active', discountPct: 6, walletBalance: 12500 }, 120);
seedAgency({ id: AGENCY_IDS.erbilHorizon, name: 'Erbil Horizon Tours', licenseNo: 'TR-3305', city: 'Erbil', phone: '+964 750 000 3344', status: 'active', discountPct: 4, walletBalance: 3200 }, 60);
seedAgency({ id: AGENCY_IDS.alFurat, name: 'Al-Furat Travel', licenseNo: 'TR-4410', city: 'Najaf', phone: '+964 780 000 5566', status: 'pending', discountPct: 0, walletBalance: 0 }, 2);

export function addTx(tx: Omit<WalletTx, 'id' | 'createdAt'>) {
  const full: WalletTx = { ...tx, id: randomUUID(), createdAt: new Date().toISOString() };
  db.txs.unshift(full);
  return full;
}

addTx({ agencyId: AGENCY_IDS.baghdadWings, type: 'topup', amount: 15000, note: 'Bank transfer', by: 'Admin' });
addTx({ agencyId: AGENCY_IDS.baghdadWings, type: 'booking', amount: -2500, note: 'Booking RH7K2M9Q', by: 'Zainab Ali' });
addTx({ agencyId: AGENCY_IDS.erbilHorizon, type: 'topup', amount: 3200, note: 'ZainCash', by: 'Admin' });

const seedBookings: Array<[string, 'flight' | 'hotel', string, string, string, string, number, number, number, Booking['status'], string]> = [
  ['RH7K2M9Q', 'flight', 'Baghdad → Istanbul', 'بغداد ← إسطنبول', 'Fly Baghdad IF 412', 'فلاي بغداد IF 412', 2500, 2650, 6, 'confirmed', AGENCY_IDS.baghdadWings],
  ['RH3P8Z4D', 'hotel', 'Taksim Grand Residence', 'تقسيم غراند ريزيدنس', '3 nights, 2 guests', '3 ليالٍ، ضيفان', 372, 372, 2, 'confirmed', ''],
  ['RH9C5T1V', 'flight', 'Erbil → Dubai', 'أربيل ← دبي', 'flydubai FZ 218', 'فلاي دبي FZ 218', 410, 427, 4, 'confirmed', AGENCY_IDS.erbilHorizon],
  ['RH2X6N8B', 'flight', 'Najaf → Jeddah', 'النجف ← جدة', 'Iraqi Airways IA 331', 'الخطوط العراقية IA 331', 780, 780, 9, 'confirmed', ''],
  ['RH4F7J3W', 'hotel', 'Haram Gate Towers', 'أبراج باب الحرم', '5 nights, 2 guests', '5 ليالٍ، ضيفان', 1050, 1050, 12, 'pending', ''],
  ['RH8H1R5K', 'flight', 'Baghdad → Tbilisi', 'بغداد ← تبليسي', 'Fly Baghdad IF 640', 'فلاي بغداد IF 640', 1880, 1999, 15, 'confirmed', AGENCY_IDS.baghdadWings],
  ['RH6M2Q9S', 'flight', 'Basra → Cairo', 'البصرة ← القاهرة', 'Iraqi Airways IA 207', 'الخطوط العراقية IA 207', 345, 345, 21, 'cancelled', ''],
];

seedBookings.forEach(([ref, kind, tEn, tAr, sEn, sAr, total, pub, d, status, agencyId]) => {
  db.bookings.push({
    ref, kind, status, total, publicTotal: pub,
    agencyId: agencyId || undefined,
    summary: { titleEn: tEn, titleAr: tAr, subtitleEn: sEn, subtitleAr: sAr, date: ago(d + 20).slice(0, 10) },
    passengers: [{ type: 'adult', firstName: 'Demo', lastName: 'Traveler' }],
    contact: { email: 'demo@example.com', phone: '+964 770 000 0000' },
    payment: agencyId ? 'wallet' : 'qicard',
    createdAt: ago(d),
  });
});
