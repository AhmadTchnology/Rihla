import type { BookingView, Draft } from './types';

const K = 'rihla.draft';
export const saveDraft = (d: Draft) => sessionStorage.setItem(K, JSON.stringify(d));
export const loadDraft = (): Draft | null => {
  try { return JSON.parse(sessionStorage.getItem(K) ?? 'null'); } catch { return null; }
};
export const clearDraft = () => sessionStorage.removeItem(K);

// The confirmation page shows what the server returned right after booking; reloading it falls back to lookup.
const R = 'rihla.receipt';
export const saveReceipt = (b: BookingView) => sessionStorage.setItem(R, JSON.stringify(b));
export const loadReceipt = (ref: string): BookingView | null => {
  try {
    const b = JSON.parse(sessionStorage.getItem(R) ?? 'null') as BookingView | null;
    return b && b.ref === ref ? b : null;
  } catch { return null; }
};
