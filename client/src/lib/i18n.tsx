import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError, api } from './api';

export type Lang = 'ar' | 'en';
export type Currency = 'USD' | 'IQD';
/** Fallback until the admin-managed rate arrives from /api/meta/settings. */
export const DEFAULT_USD_TO_IQD = 1310;

interface I18n {
  lang: Lang;
  dir: 'rtl' | 'ltr';
  setLang: (l: Lang) => void;
  /** Inline translation: tr('عربي', 'English'). */
  tr: (ar: string, en: string) => string;
  /** Pick the `<key>Ar` / `<key>En` field of an object. */
  pick: (o: object, key: string) => string;
  currency: Currency;
  setCurrency: (c: Currency) => void;
  money: (usd: number) => string;
  date: (iso: string, style?: 'short' | 'long' | 'day') => string;
  err: (e: unknown) => string;
}

const Ctx = createContext<I18n>(null as unknown as I18n);
export const useI18n = () => useContext(Ctx);

const ERRORS: Record<string, [string, string]> = {
  BAD_CREDENTIALS: ['البريد الإلكتروني أو كلمة المرور غير صحيحة', 'Email or password is incorrect'],
  EMAIL_TAKEN: ['هذا البريد الإلكتروني مسجّل مسبقاً', 'This email is already registered'],
  OFFER_EXPIRED: ['هذا السعر لم يعد متاحاً. ابحث من جديد لعرض الأسعار الحالية.', 'This fare is no longer available. Search again to see current prices.'],
  INSUFFICIENT_BALANCE: ['رصيد المحفظة لا يكفي لهذا الحجز. اشحن المحفظة أو اختر طريقة دفع أخرى.', 'The wallet balance is not enough. Top up the wallet or choose another payment method.'],
  AGENCY_NOT_ACTIVE: ['حساب الوكالة لم يُفعَّل بعد. سنراجع الطلب ونتواصل معك.', 'Your agency account is not active yet. We will review it and contact you.'],
  RATE_LIMITED: ['محاولات كثيرة. حاول بعد دقيقة.', 'Too many attempts. Try again in a minute.'],
  UNAUTHENTICATED: ['سجّل الدخول للمتابعة', 'Sign in to continue'],
  FORBIDDEN: ['ليست لديك صلاحية لهذه الصفحة', 'You do not have access to this page'],
  NOT_FOUND: ['لم نجد ما تبحث عنه', 'We could not find that'],
  PRICE_CHANGED: ['تغيّر السعر منذ بحثك. راجع السعر الجديد ثم أكّد الحجز.', 'The price changed since you searched. Review the new price, then confirm.'],
  OFFER_GONE: ['هذه الرحلة لم تعد متاحة. ابحث من جديد.', 'This flight is no longer available. Search again.'],
  PRICE_CHECK_FAILED: ['تعذّر التحقق من السعر الحالي. حاول بعد دقيقة.', 'We could not verify the current fare. Try again in a minute.'],
  SEARCH_BUSY: ['نحن نجلب الأسعار الآن. حاول بعد لحظات.', 'We are busy fetching fares. Try again in a few seconds.'],
  SEARCH_UNAVAILABLE: ['الأسعار غير متاحة مؤقتاً لهذا البحث. حاول بعد قليل.', 'Fares are temporarily unavailable for this search. Try again shortly.'],
  NO_FARES_YET: ['لا توجد أسعار لهذا البحث حالياً. جرّب تاريخاً آخر.', 'No fares are available for this search yet. Try another date.'],
  UNKNOWN_AIRPORT: ['هذا المطار غير متاح حالياً.', 'We do not serve this airport yet.'],
  BAD_DATE: ['اختر تاريخ سفر من اليوم وحتى 11 شهراً.', 'Choose a travel date from today up to 11 months ahead.'],
  BAD_TRIP: ['رحلة العودة لا تطابق رحلة الذهاب.', 'The return flight does not match the outbound flight.'],
  PASSPORT_EXPIRY: ['يجب أن يكون الجواز صالحاً 6 أشهر على الأقل بعد السفر.', 'The passport must be valid for at least 6 months after the trip.'],
  ALREADY_TICKETED: ['صدرت تذاكر هذا الحجز. تواصل مع الدعم لتعديله.', 'This booking is already ticketed. Contact support to change it.'],
  ALREADY_HANDLED: ['تمت معالجة هذا الطلب مسبقاً.', 'This request was already handled.'],
  PAX_MISMATCH: ['تغيّر عدد المسافرين. ابحث من جديد.', 'The travelers changed. Search again.'],
  BAD_NATIONALITY: ['اختر جنسية صحيحة لكل مسافر.', 'Choose a valid nationality for every traveler.'],
  PROVIDER_DECLINED: ['رفض مزوّد الرحلات هذا الحجز. ابحث من جديد.', 'The flight provider declined this booking. Search again.'],
  PROVIDER_UNAVAILABLE: ['تعذّر الاتصال بمزوّد الرحلات. حاول بعد قليل.', 'Could not reach the flight provider. Try again shortly.'],
  PROVIDER_BUSY: ['مزوّد الرحلات مشغول. حاول بعد قليل.', 'The flight provider is busy. Try again shortly.'],
  PROVIDER_NOT_CONFIGURED: ['البحث عن الرحلات غير متاح حالياً.', 'Flight search is not available right now.'],
  BOOKING_CANCELLED: ['هذا الحجز ملغى. أنشئ حجزاً جديداً.', 'This booking is cancelled. Create a new one.'],
  NATIONAL_ID_REQUIRED: ['أدخل الرقم الوطني (10 أرقام) لكل مسافر إيراني.', 'Enter the 10 digit national ID for each Iranian traveler.'],
  PAYMENT_REQUIRED: ['تواصل معنا للدفع وإتمام هذا الحجز.', 'Please contact us to pay for and complete this booking.'],
  CONTACT_SUPPORT: ['تم حجز مقعدك. تواصل معنا للإلغاء أو الاسترداد.', 'Your seat is reserved. Contact us to cancel or refund.'],
  PROVIDER_FUNDS: ['لا يمكننا إصدار هذه التذكرة الآن. تواصل معنا.', 'We cannot issue this ticket right now. Please contact us.'],
  DUPLICATE_PASSENGER: ['يوجد حجز سابق لأحد المسافرين. تواصل معنا.', 'One of these travelers already has a reservation. Contact us.'],
  TOO_MANY_PASSENGERS: ['لا يمكن حجز هذا العدد عبر الموقع. تواصل معنا.', 'This group cannot be booked online. Contact us.'],
  NETWORK: ['تعذّر الاتصال بالخادم. تحقق من الإنترنت وحاول مجدداً.', 'Could not reach the server. Check your connection and try again.'],
  API_UNREACHABLE: ['خدمة الحجز غير متاحة مؤقتاً. حاول بعد قليل.', 'The booking service is temporarily unreachable. Try again shortly.'],
  ORIGIN_NOT_ALLOWED: ['هذا الموقع غير مصرّح له بالاتصال بالخدمة.', 'This site is not allowed to use the service.'],
};

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => (localStorage.getItem('rihla.lang') as Lang) || 'ar');
  const [currency, setCurrencyState] = useState<Currency>(() => (localStorage.getItem('rihla.cur') as Currency) || 'USD');
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const [usdToIqd, setUsdToIqd] = useState(DEFAULT_USD_TO_IQD);
  useEffect(() => {
    api.get<{ usdToIqd: number }>('/meta/settings').then((s) => { if (s?.usdToIqd > 0) setUsdToIqd(s.usdToIqd); }).catch(() => undefined);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    document.title = lang === 'ar' ? 'رحلة | حجز الطيران والفنادق' : 'Rihla | Flights and hotels';
  }, [lang, dir]);

  const setLang = useCallback((l: Lang) => { localStorage.setItem('rihla.lang', l); setLangState(l); }, []);
  const setCurrency = useCallback((c: Currency) => { localStorage.setItem('rihla.cur', c); setCurrencyState(c); }, []);

  const value = useMemo<I18n>(() => {
    const loc = lang === 'ar' ? 'ar-IQ-u-nu-latn' : 'en-GB';
    const nl = lang === 'ar' ? 'ar-IQ-u-nu-latn' : 'en-US';
    const nf0 = new Intl.NumberFormat(nl, { maximumFractionDigits: 0 });
    const nf2 = new Intl.NumberFormat(nl, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return {
      lang, dir, setLang, currency, setCurrency,
      tr: (ar, en) => (lang === 'ar' ? ar : en),
      pick: (o, key) => {
        const r = o as Record<string, unknown>;
        return String(r[key + (lang === 'ar' ? 'Ar' : 'En')] ?? r[lang === 'ar' ? 'ar' : 'en'] ?? '');
      },
      money: (usd) => {
        if (currency === 'IQD') {
          const v = Math.round((usd * usdToIqd) / 250) * 250; // IQD is shown rounded; the amount charged is in USD
          return lang === 'ar' ? `${nf0.format(v)} د.ع` : `IQD ${nf0.format(v)}`;
        }
        return `$${(Number.isInteger(usd) ? nf0 : nf2).format(usd)}`;
      },
      date: (iso, style = 'short') => {
        const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
        const o: Intl.DateTimeFormatOptions =
          style === 'day' ? { weekday: 'short', day: 'numeric', month: 'short' }
          : style === 'long' ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
          : { day: 'numeric', month: 'short', year: 'numeric' };
        return new Intl.DateTimeFormat(loc, o).format(d);
      },
      err: (e) => {
        if (e instanceof ApiError) {
          const m = e.code && ERRORS[e.code];
          return m ? (lang === 'ar' ? m[0] : m[1]) : e.message;
        }
        return lang === 'ar' ? 'حدث خطأ غير متوقع. حاول مرة أخرى.' : 'Something went wrong. Try again.';
      },
    };
  }, [lang, dir, currency, usdToIqd, setLang, setCurrency]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const time = (iso?: string | null) => (iso && iso.length >= 16 ? iso.slice(11, 16) : '--:--');
export const dur = (min: number | null | undefined, lang: Lang) => {
  if (!min) return '';
  const h = Math.floor(min / 60), m = min % 60;
  return lang === 'ar' ? `${h}س ${m}د` : `${h}h ${m}m`;
};
/** Today in the visitor's own timezone (UTC would still say yesterday after midnight in Baghdad). */
export const todayStr = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
/** Calendar days between departure and arrival, shown as +1 on overnight flights. */
export const dayShift = (from?: string | null, to?: string | null) => (from && to ? Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / 86400000) : 0);
export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
