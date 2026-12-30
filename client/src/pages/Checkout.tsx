import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Plane, Wallet, Landmark, Smartphone, Building2, Banknote, Info } from 'lucide-react';
import { useI18n, time, dur, todayStr } from '../lib/i18n';
import { FlightDetails } from '../components/FlightDetails';
import { countryOptions } from '../lib/countries';
import { useAuth } from '../lib/auth';
import { ApiError } from '../lib/api';
import { clearDraft, loadDraft, saveReceipt } from '../lib/draft';
import { bookTrip, quoteTrip, type BookInput, type Quote } from '../lib/flights';
import { useAirports } from '../lib/meta';
import type { FareLeg } from '../lib/types';

type PayId = 'office' | 'bank' | 'zaincash' | 'qicard' | 'fastpay';
const methods: Array<[PayId, typeof Landmark, string, string]> = [
  ['office', Building2, 'الدفع في المكتب', 'Pay at our office'],
  ['bank', Banknote, 'تحويل مصرفي', 'Bank transfer'],
  ['zaincash', Smartphone, 'زين كاش', 'ZainCash'],
  ['qicard', Landmark, 'كي كارد', 'Qi Card'],
  ['fastpay', Smartphone, 'فاست باي', 'FastPay'],
];

type PType = 'adult' | 'child' | 'infant';
interface Pax { type: PType; title: string; firstName: string; lastName: string; dob: string; passport: string; passportExpiry: string; nationality: string; nationalId?: string }
const blank = (type: PType): Pax => ({ type, title: type === 'adult' ? 'MR' : 'MSTR', firstName: '', lastName: '', dob: '', passport: '', passportExpiry: '', nationality: 'IQ' });
const TITLES: Record<PType, string[]> = { adult: ['MR', 'MRS', 'MS'], child: ['MSTR', 'MISS'], infant: ['MSTR', 'MISS'] };

const latin = /^[A-Za-z][A-Za-z '\-]*$/;
const ageOn = (dob: string, on: string) => {
  const b = new Date(`${dob}T00:00:00Z`), d = new Date(`${on}T00:00:00Z`);
  let a = d.getUTCFullYear() - b.getUTCFullYear();
  if (d.getUTCMonth() < b.getUTCMonth() || (d.getUTCMonth() === b.getUTCMonth() && d.getUTCDate() < b.getUTCDate())) a--;
  return a;
};
const newKey = () => (crypto.randomUUID?.() ?? `${Date.now()}${Math.random().toString(36).slice(2)}`).replace(/-/g, '');

function Summary({ leg }: { leg: FareLeg }) {
  const { tr, lang, pick, date } = useI18n();
  const airports = useAirports();
  const city = (c: string) => { const a = airports.find((x) => x.code === c); return a ? pick(a, 'city') : c; };
  const stops = leg.stops ?? 0;
  return (
    <div className="sum-leg">
      <b>{city(leg.from)} {lang === 'ar' ? '←' : '→'} {city(leg.to)}</b>
      <span className="muted small">{date((leg.departAt ?? leg.date).slice(0, 10), 'day')} · <span className="num ltr">{time(leg.departAt)}–{time(leg.arriveAt)}</span></span>
      <span className="muted small">{leg.airline} {leg.flightNos.join(', ')} · {dur(leg.durationMin, lang)} · {stops === 0 ? tr('مباشرة', 'Direct') : `${stops} ${tr('توقف', stops === 1 ? 'stop' : 'stops')}${leg.via.length ? ` (${leg.via.join(', ')})` : ''}`}</span>
      <FlightDetails segments={leg.segments} />
    </div>
  );
}

export default function Checkout() {
  const draft = useMemo(loadDraft, []);
  const { tr, lang, money, date, err } = useI18n();
  const { user, agency } = useAuth();
  const nav = useNavigate();
  const idem = useRef(newKey());
  const flight = draft?.kind === 'flight' ? draft : null;

  const [pax, setPax] = useState<Pax[]>(() => !flight ? [] : [
    ...Array.from({ length: flight.query.adults }, () => blank('adult')),
    ...Array.from({ length: flight.query.children }, () => blank('child')),
    ...Array.from({ length: flight.query.infants }, () => blank('infant')),
  ]);
  const [contact, setContact] = useState({ name: user?.name ?? '', email: user?.email ?? '', phone: user?.phone ?? '' });
  const wallet = user?.role === 'agency' && agency?.status === 'active';
  const [pay, setPay] = useState<PayId | 'wallet'>(wallet ? 'wallet' : 'office');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errs, setErrs] = useState<Set<string>>(new Set());
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteErr, setQuoteErr] = useState<unknown>(null);
  const [changed, setChanged] = useState<{ from: number; to: number } | null>(null);

  // The server prices the trip (admin raise, agency rate, number of travelers); the page only displays it.
  useEffect(() => {
    if (!flight) return;
    let live = true;
    quoteTrip({ offerId: flight.outbound.id, returnOfferId: flight.inbound?.id, adults: flight.query.adults, children: flight.query.children, infants: flight.query.infants })
      .then((q) => live && setQuote(q)).catch((e) => live && setQuoteErr(e));
    return () => { live = false; };
  }, [flight]);

  if (!flight) return <Navigate to="/" replace />; // hotels have no data source yet
  const label = { adult: tr('بالغ', 'Adult'), child: tr('طفل', 'Child'), infant: tr('رضيع', 'Infant') };
  const lastDate = flight.inbound?.date ?? flight.outbound.date;
  const today = todayStr();
  const minExpiry = new Date(Date.parse(`${lastDate}T00:00:00Z`) + 180 * 86400000).toISOString().slice(0, 10);

  const set = (i: number, k: keyof Pax, v: string) => setPax(pax.map((p, n) => (n === i ? { ...p, [k]: k === 'passport' ? v.toUpperCase().replace(/\s/g, '') : v } : p)));

  const validate = () => {
    const bad = new Set<string>();
    let msg = '';
    pax.forEach((p, i) => {
      if (!latin.test(p.firstName.trim())) bad.add(`f${i}`);
      if (!latin.test(p.lastName.trim())) bad.add(`l${i}`);
      if (!p.dob || p.dob > today) bad.add(`d${i}`);
      else {
        const a = ageOn(p.dob, lastDate);
        if (!(p.type === 'adult' ? a >= 12 : p.type === 'child' ? a >= 2 && a <= 11 : a < 2)) { bad.add(`d${i}`); msg ||= tr('تاريخ الميلاد لا يطابق فئة المسافر (بالغ 12+، طفل 2–11، رضيع أقل من 2) في يوم السفر.', 'A date of birth does not match the traveler type (adult 12+, child 2–11, infant under 2) on the travel date.'); }
      }
      if (!/^[A-Z0-9]{6,12}$/.test(p.passport)) bad.add(`p${i}`);
      if (!p.passportExpiry || p.passportExpiry < minExpiry) { bad.add(`x${i}`); msg ||= tr('يجب أن يكون الجواز صالحاً 6 أشهر على الأقل بعد تاريخ السفر.', 'The passport must be valid for at least 6 months after the trip.'); }
      if (p.nationality.trim().length < 2) bad.add(`n${i}`);
      if (quote?.requiresNationalId && p.nationality === 'IR' && !/^\d{10}$/.test(p.nationalId?.trim() ?? '')) { bad.add(`i${i}`); msg ||= tr('أدخل الرقم الوطني الإيراني (10 أرقام).', 'Enter the 10 digit Iranian national ID.'); }
    });
    if (contact.name.trim().length < 2) bad.add('cn');
    if (!/^\S+@\S+\.\S+$/.test(contact.email)) bad.add('email');
    if (!/^\+?[0-9 ()\-]{7,20}$/.test(contact.phone.trim())) bad.add('phone');
    setErrs(bad);
    if (bad.size) setError(msg || tr('أكمل الحقول المميّزة بالأحمر. الأسماء بحروف لاتينية كما في الجواز.', 'Complete the fields marked in red. Names must be in Latin letters as in the passport.'));
    return !bad.size;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quote || busy || !validate()) { if (quote) window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    setBusy(true); setError(''); setChanged(null);
    try {
      const input: BookInput = {
        offerId: flight.outbound.id, returnOfferId: flight.inbound?.id, expectedTotal: quote.total, idempotencyKey: idem.current,
        passengers: pax.map((p) => ({ ...p, firstName: p.firstName.trim(), lastName: p.lastName.trim(), nationality: p.nationality.trim(), nationalId: p.nationality === 'IR' && p.nationalId ? p.nationalId.trim() : undefined })),
        contact: { name: contact.name.trim(), email: contact.email.trim(), phone: contact.phone.trim() },
        payment: pay,
      };
      const result = await bookTrip(input);
      saveReceipt(result);
      clearDraft();
      nav(`/booking/${result.ref}`, { replace: true });
    } catch (x) {
      if (x instanceof ApiError && x.code === 'PRICE_CHANGED' && typeof x.data?.newTotal === 'number') {
        setChanged({ from: quote.total, to: x.data.newTotal as number });
        setQuote({ ...quote, total: x.data.newTotal as number });
        idem.current = newKey(); // a different price is a different booking attempt
      } else {
        setError(err(x));
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    setBusy(false);
  };
  const inv = (k: string) => (errs.has(k) ? { 'aria-invalid': true as const } : {});

  if (quoteErr) {
    return (
      <div className="page"><div className="container" style={{ maxWidth: 620, paddingTop: '2rem' }}>
        <div className="alert alert-err" role="alert">{err(quoteErr)}</div>
        <Link to={`/flights?from=${flight.query.from}&to=${flight.query.to}&date=${flight.query.date}${flight.query.returnDate ? `&ret=${flight.query.returnDate}` : ''}&adults=${flight.query.adults}&children=${flight.query.children}&infants=${flight.query.infants}`} className="btn btn-primary">{tr('ابحث من جديد', 'Search again')}</Link>
      </div></div>
    );
  }

  const total = quote?.total ?? 0;
  return (
    <div className="page">
      <div className="container checkout">
        <form onSubmit={submit} noValidate className="co-main">
          <h1>{tr('أكمل الحجز', 'Complete your booking')}</h1>
          {changed && <div className="alert alert-info" role="alert">{tr(`تغيّر السعر من ${money(changed.from)} إلى ${money(changed.to)}. راجع السعر الجديد ثم أكّد الحجز مرة أخرى.`, `The price changed from ${money(changed.from)} to ${money(changed.to)}. Review the new price, then confirm again.`)}</div>}
          {error && <div className="alert alert-err" role="alert">{error} <Link className="link-more" to={`/flights?from=${flight.query.from}&to=${flight.query.to}&date=${flight.query.date}${flight.query.returnDate ? `&ret=${flight.query.returnDate}` : ''}&adults=${flight.query.adults}&children=${flight.query.children}&infants=${flight.query.infants}`}>{tr('ابحث من جديد', 'Search again')}</Link></div>}

          <section className="panel panel-pad stack">
            <h3>{tr('بيانات المسافرين', 'Traveler details')}</h3>
            <p className="muted small">{tr('اكتب الأسماء بحروف لاتينية كما في جواز السفر تماماً؛ لا يمكن تعديلها بعد إصدار التذكرة.', 'Enter names in Latin letters exactly as in the passport; they cannot be changed after the ticket is issued.')}</p>
            {pax.map((p, i) => (
              <fieldset className="pax-form" key={i}>
                <legend>{label[p.type]} {pax.filter((x) => x.type === p.type).length > 1 ? pax.slice(0, i + 1).filter((x) => x.type === p.type).length : ''}</legend>
                <div className="form-grid">
                  <div className="field"><label htmlFor={`t${i}`}>{tr('اللقب', 'Title')}</label>
                    <select id={`t${i}`} value={p.title} onChange={(e) => set(i, 'title', e.target.value)}>{TITLES[p.type].map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
                  <div className="field"><label htmlFor={`f${i}`}>{tr('الاسم الأول', 'First name')}</label><input id={`f${i}`} dir="ltr" autoComplete="given-name" value={p.firstName} onChange={(e) => set(i, 'firstName', e.target.value)} {...inv(`f${i}`)} /></div>
                  <div className="field"><label htmlFor={`l${i}`}>{tr('اسم العائلة', 'Last name')}</label><input id={`l${i}`} dir="ltr" autoComplete="family-name" value={p.lastName} onChange={(e) => set(i, 'lastName', e.target.value)} {...inv(`l${i}`)} /></div>
                  <div className="field"><label htmlFor={`d${i}`}>{tr('تاريخ الميلاد', 'Date of birth')}</label><input id={`d${i}`} type="date" max={today} value={p.dob} onChange={(e) => set(i, 'dob', e.target.value)} {...inv(`d${i}`)} /></div>
                  <div className="field"><label htmlFor={`n${i}`}>{tr('الجنسية', 'Nationality')}</label><select id={`n${i}`} value={p.nationality} onChange={(e) => set(i, 'nationality', e.target.value)} {...inv(`n${i}`)}>{countryOptions(lang).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</select></div>
                  <div className="field"><label htmlFor={`p${i}`}>{tr('رقم جواز السفر', 'Passport number')}</label><input id={`p${i}`} className="ltr" dir="ltr" autoComplete="off" value={p.passport} onChange={(e) => set(i, 'passport', e.target.value)} {...inv(`p${i}`)} /></div>
                  {quote?.requiresNationalId && p.nationality === 'IR' && <div className="field"><label htmlFor={`i${i}`}>{tr('الرقم الوطني', 'National ID')}</label><input id={`i${i}`} dir="ltr" inputMode="numeric" maxLength={10} value={p.nationalId ?? ''} onChange={(e) => set(i, 'nationalId', e.target.value)} {...inv(`i${i}`)} /></div>}
                  <div className="field"><label htmlFor={`x${i}`}>{tr('انتهاء الجواز', 'Passport expiry')}</label><input id={`x${i}`} type="date" min={minExpiry} value={p.passportExpiry} onChange={(e) => set(i, 'passportExpiry', e.target.value)} {...inv(`x${i}`)} /></div>
                </div>
              </fieldset>
            ))}
          </section>

          <section className="panel panel-pad stack">
            <h3>{tr('بيانات التواصل', 'Contact')}</h3>
            <div className="form-grid">
              <div className="field"><label htmlFor="cn">{tr('الاسم', 'Name')}</label><input id="cn" autoComplete="name" value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} {...inv('cn')} /></div>
              <div className="field"><label htmlFor="em">{tr('البريد الإلكتروني', 'Email')}</label><input id="em" type="email" dir="ltr" autoComplete="email" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} {...inv('email')} /></div>
              <div className="field"><label htmlFor="ph">{tr('رقم الهاتف', 'Phone')}</label><input id="ph" type="tel" dir="ltr" autoComplete="tel" placeholder="+964 7XX XXX XXXX" value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} {...inv('phone')} /></div>
            </div>
          </section>

          <section className="panel panel-pad stack">
            <h3>{wallet ? tr('طريقة الدفع', 'Payment') : tr('طريقة الدفع المفضلة', 'Preferred payment method')}</h3>
            <div className="pay-list" role="radiogroup">
              {wallet && (
                <label data-on={pay === 'wallet'}><input type="radio" name="pay" checked={pay === 'wallet'} onChange={() => setPay('wallet')} />
                  <Wallet size={20} /><span className="grow">{tr('محفظة الوكالة', 'Agency wallet')}<small className="muted" style={{ display: 'block' }}>{tr('الرصيد', 'Balance')}: <b className="num">{money(agency!.walletBalance)}</b></small></span></label>
              )}
              {methods.map(([id, Icon, ar, en]) => (
                <label key={id} data-on={pay === id}><input type="radio" name="pay" checked={pay === id} onChange={() => setPay(id)} /><Icon size={20} /><span className="grow">{lang === 'ar' ? ar : en}</span></label>
              ))}
            </div>
            <p className="muted small row" style={{ gap: '.4rem', alignItems: 'flex-start' }}><Info size={14} style={{ flexShrink: 0, marginTop: 3 }} />{pay === 'wallet'
              ? tr('يُخصم المبلغ من رصيد المحفظة فوراً.', 'The amount is deducted from your wallet balance immediately.')
              : tr('لا يُسحب أي مبلغ عبر الموقع. بعد الحجز سيتصل بك فريقنا لترتيب الدفع وإصدار التذاكر.', 'No money is taken on the website. After you book, our team will contact you to arrange payment and issue your tickets.')}</p>
          </section>
          {quote?.canBookOnline === false && <div className="alert alert-info">{tr('لإتمام هذا الحجز تواصل معنا للدفع أولاً.', 'To complete this booking, please contact us to pay first.')}</div>}
          <button className="btn btn-primary btn-block" style={{ minHeight: 52 }} disabled={busy || !quote || quote.canBookOnline === false}>{busy ? tr('جارٍ التأكيد…', 'Confirming…') : `${tr('تأكيد الحجز', 'Confirm booking')}${quote ? ` · ${money(total)}` : ''}`}</button>
        </form>

        <aside className="co-side panel">
          <div className="panel-pad">
            <h3 className="row" style={{ gap: '.5rem', marginBottom: '.9rem' }}><Plane size={19} />{tr('ملخص الحجز', 'Booking summary')}</h3>
            <div className="stack" style={{ gap: '.7rem' }}>
              <Summary leg={flight.outbound} />
              {flight.inbound && <Summary leg={flight.inbound} />}
              <span className="muted small">{flight.query.adults} {tr('بالغ', 'adults')}{flight.query.children ? `, ${flight.query.children} ${tr('طفل', 'children')}` : ''}{flight.query.infants ? `, ${flight.query.infants} ${tr('رضيع', 'infants')}` : ''} · {date(flight.query.date, 'day')}</span>
            </div>
          </div>
          <div className="sum-total">
            {!quote && <div className="skel" style={{ height: 56 }} />}
            {quote && quote.agencyRate && <div className="row between small"><span className="muted">{tr('السعر العام', 'Public price')}</span><s className="num muted">{money(quote.publicTotal)}</s></div>}
            {quote && quote.agencyRate && <div className="row between small"><span className="muted">{tr('خصم الوكالة', 'Agency discount')}</span><span className="num" style={{ color: 'var(--ok)' }}>−{money(quote.publicTotal - quote.total)}</span></div>}
            {quote && <div className="row between small"><span className="muted">{tr('للمسافر', 'Per traveler')}</span><span className="num">{money(quote.perPerson)}</span></div>}
            <div className="row between"><b>{tr('الإجمالي', 'Total')}</b><b className="num" style={{ fontSize: '1.4rem' }}>{quote ? money(total) : '—'}</b></div>
            <small className="muted">{tr('شامل الضرائب والرسوم', 'Taxes and fees included')}</small>
          </div>
        </aside>
      </div>
      <div className="container" style={{ marginTop: '1rem' }}><Link to="/" className="link-more small">{tr('إلغاء والعودة للرئيسية', 'Cancel and return home')}</Link></div>
    </div>
  );
}
