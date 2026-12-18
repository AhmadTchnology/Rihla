import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError } from './api';

export type Lang = 'ar' | 'en';
export type Currency = 'USD' | 'IQD';
/** Demo rate. Replace with a rate from your API or settings table. */
export const USD_TO_IQD = 1310;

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
};

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => (localStorage.getItem('rihla.lang') as Lang) || 'ar');
  const [currency, setCurrencyState] = useState<Currency>(() => (localStorage.getItem('rihla.cur') as Currency) || 'USD');
  const dir = lang === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    document.title = lang === 'ar' ? 'رحلة | حجز الطيران والفنادق' : 'Rihla | Flights and hotels';
  }, [lang, dir]);

  const setLang = useCallback((l: Lang) => { localStorage.setItem('rihla.lang', l); setLangState(l); }, []);
  const setCurrency = useCallback((c: Currency) => { localStorage.setItem('rihla.cur', c); setCurrencyState(c); }, []);

  const value = useMemo<I18n>(() => {
    const loc = lang === 'ar' ? 'ar-IQ-u-nu-latn' : 'en-GB';
    const nf0 = new Intl.NumberFormat(lang === 'ar' ? 'ar-IQ-u-nu-latn' : 'en-US', { maximumFractionDigits: 0 });
    return {
      lang, dir, setLang, currency, setCurrency,
      tr: (ar, en) => (lang === 'ar' ? ar : en),
      pick: (o, key) => {
        const r = o as Record<string, unknown>;
        return String(r[key + (lang === 'ar' ? 'Ar' : 'En')] ?? r[lang === 'ar' ? 'ar' : 'en'] ?? '');
      },
      money: (usd) => {
        if (currency === 'IQD') {
          const v = Math.round((usd * USD_TO_IQD) / 250) * 250;
          return lang === 'ar' ? `${nf0.format(v)} د.ع` : `IQD ${nf0.format(v)}`;
        }
        return `$${nf0.format(Math.round(usd))}`;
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
  }, [lang, dir, currency, setLang, setCurrency]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const time = (iso: string) => iso.slice(11, 16);
export const dur = (min: number, lang: Lang) => {
  const h = Math.floor(min / 60), m = min % 60;
  return lang === 'ar' ? `${h}س ${m}د` : `${h}h ${m}m`;
};
export const todayStr = () => new Date().toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
