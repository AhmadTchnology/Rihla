import type { Booking, Draft } from './types';

const K = 'rihla.draft';
export const saveDraft = (d: Draft) => sessionStorage.setItem(K, JSON.stringify(d));
export const loadDraft = (): Draft | null => {
  try { return JSON.parse(sessionStorage.getItem(K) ?? 'null'); } catch { return null; }
};
export const saveReceipt = (b: Booking) => sessionStorage.setItem('rihla.receipt', JSON.stringify(b));
export const loadReceipt = (ref: string): Booking | null => {
  try {
    const b = JSON.parse(sessionStorage.getItem('rihla.receipt') ?? 'null') as Booking | null;
    return b && b.ref === ref ? b : null;
  } catch { return null; }
};
