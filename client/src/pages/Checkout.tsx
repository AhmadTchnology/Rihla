import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Plane, BedDouble, Wallet, Landmark, CreditCard, Smartphone, Building2, Lock } from 'lucide-react';
import { api } from '../lib/api';
import { useI18n, time, dur } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { loadDraft, saveReceipt } from '../lib/draft';
import type { Booking, Passenger } from '../lib/types';
import { useAirports } from '../lib/meta';

const methods = [
  ['qicard', Landmark, 'كي كارد', 'Qi Card'], ['zaincash', Smartphone, 'زين كاش', 'ZainCash'], ['fastpay', Smartphone, 'فاست باي', 'FastPay'],
  ['card', CreditCard, 'بطاقة Visa / Mastercard', 'Visa / Mastercard'], ['office', Building2, 'الدفع في المكتب (يُثبَّت الحجز بعد الدفع)', 'Pay at the office (confirmed after payment)'],
] as const;

export default function Checkout() {
  const draft = useMemo(loadDraft, []);
  const { tr, lang, money, pick, date, err } = useI18n();
  const { user, agency } = useAuth();
  const nav = useNavigate();
  const airports = useAirports();
  const [pax, setPax] = useState<Passenger[]>(() => {
    if (!draft) return [];
    if (draft.kind === 'hotel') return [{ type: 'adult', firstName: '', lastName: '' }];
    const q = draft.query;
    return [
      ...Array.from({ length: q.adults }, () => ({ type: 'adult' as const, firstName: '', lastName: '', passport: '', dob: '' })),
      ...Array.from({ length: q.children }, () => ({ type: 'child' as const, firstName: '', lastName: '', passport: '', dob: '' })),
      ...Array.from({ length: q.infants }, () => ({ type: 'infant' as const, firstName: '', lastName: '', passport: '', dob: '' })),
    ];
  });
  const [contact, setContact] = useState({ email: user?.email ?? '', phone: '' });
  const wallet = user?.role === 'agency' && agency?.status === 'active';
  const [pay, setPay] = useState<string>(wallet ? 'wallet' : 'qicard');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errs, setErrs] = useState<Set<string>>(new Set());

  if (!draft) return <Navigate to="/" replace />;
  const total = draft.kind === 'flight' ? draft.offer.price : draft.room.total;
  const publicTotal = draft.kind === 'flight' ? draft.offer.publicPrice : draft.room.publicTotal;
  const city = (c: string) => { const a = airports.find((x) => x.code === c); return a ? pick(a, 'city') : c; };
  const label = { adult: tr('بالغ', 'Adult'), child: tr('طفل', 'Child'), infant: tr('رضيع', 'Infant') };
  const intl = true;

  const set = (i: number, k: keyof Passenger, v: string) => setPax(pax.map((p, n) => (n === i ? { ...p, [k]: v } : p)));
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const bad = new Set<string>();
    pax.forEach((p, i) => {
      if (!p.firstName.trim()) bad.add(`f${i}`);
      if (!p.lastName.trim()) bad.add(`l${i}`);
      if (draft.kind === 'flight' && intl && !p.passport?.trim()) bad.add(`p${i}`);
    });
    if (!/^\S+@\S+\.\S+$/.test(contact.email)) bad.add('email');
    if (contact.phone.trim().length < 6) bad.add('phone');
    setErrs(bad);
    if (bad.size) { setError(tr('أكمل الحقول المميّزة بالأحمر.', 'Complete the fields marked in red.')); return; }
    setBusy(true); setError('');
    try {
      const passengers = pax.map((p) => ({ ...p, dob: p.dob || undefined, passport: p.passport || undefined }));
      const body = draft.kind === 'flight'
        ? { kind: 'flight', query: draft.query, offerId: draft.offer.id, passengers, contact, payment: pay }
        : { kind: 'hotel', hotelId: draft.hotel.id, roomId: draft.room.id, query: draft.query, passengers, contact, payment: pay };
      const b = await api.post<Booking>('/bookings', body);
      saveReceipt(b);
      sessionStorage.removeItem('rihla.draft');
      nav(`/booking/${b.ref}`, { replace: true });
    } catch (x) { setError(err(x)); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    setBusy(false);
  };
  const inv = (k: string) => (errs.has(k) ? { 'aria-invalid': true as const } : {});

  return (
    <div className="page">
      <div className="container checkout">
        <form onSubmit={submit} noValidate className="co-main">
          <h1>{tr('أكمل الحجز', 'Complete your booking')}</h1>
          {error && <div className="alert alert-err" role="alert">{error}</div>}

          <section className="panel panel-pad stack">
            <h3>{draft.kind === 'flight' ? tr('بيانات المسافرين', 'Traveler details') : tr('بيانات النزيل الرئيسي', 'Lead guest')}</h3>
            {draft.kind === 'flight' && <p className="muted small">{tr('اكتب الأسماء كما في جواز السفر بالأحرف اللاتينية.', 'Enter names exactly as in the passport, in Latin letters.')}</p>}
            {pax.map((p, i) => (
              <fieldset className="pax-form" key={i}>
                <legend>{label[p.type]} {pax.filter((x) => x.type === p.type).length > 1 ? pax.slice(0, i + 1).filter((x) => x.type === p.type).length : ''}</legend>
                <div className="form-grid">
                  <div className="field"><label htmlFor={`f${i}`}>{tr('الاسم الأول', 'First name')}</label><input id={`f${i}`} dir="auto" autoComplete="given-name" value={p.firstName} onChange={(e) => set(i, 'firstName', e.target.value)} {...inv(`f${i}`)} /></div>
                  <div className="field"><label htmlFor={`l${i}`}>{tr('اسم العائلة', 'Last name')}</label><input id={`l${i}`} dir="auto" autoComplete="family-name" value={p.lastName} onChange={(e) => set(i, 'lastName', e.target.value)} {...inv(`l${i}`)} /></div>
                  {draft.kind === 'flight' && (<>
                    <div className="field"><label htmlFor={`d${i}`}>{tr('تاريخ الميلاد', 'Date of birth')}</label><input id={`d${i}`} type="date" value={p.dob} onChange={(e) => set(i, 'dob', e.target.value)} /></div>
                    <div className="field"><label htmlFor={`p${i}`}>{tr('رقم جواز السفر', 'Passport number')}</label><input id={`p${i}`} className="ltr" dir="ltr" value={p.passport} onChange={(e) => set(i, 'passport', e.target.value)} {...inv(`p${i}`)} /></div>
                  </>)}
                </div>
              </fieldset>
            ))}
          </section>

          <section className="panel panel-pad stack">
            <h3>{tr('بيانات التواصل', 'Contact')}</h3>
            <div className="form-grid">
              <div className="field"><label htmlFor="em">{tr('البريد الإلكتروني', 'Email')}</label><input id="em" type="email" dir="ltr" autoComplete="email" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} {...inv('email')} /></div>
              <div className="field"><label htmlFor="ph">{tr('رقم الهاتف', 'Phone')}</label><input id="ph" type="tel" dir="ltr" autoComplete="tel" placeholder="+964 7XX XXX XXXX" value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} {...inv('phone')} /></div>
            </div>
          </section>

          <section className="panel panel-pad stack">
            <h3>{tr('طريقة الدفع', 'Payment')}</h3>
            <div className="pay-list" role="radiogroup">
              {wallet && (
                <label data-on={pay === 'wallet'}><input type="radio" name="pay" checked={pay === 'wallet'} onChange={() => setPay('wallet')} />
                  <Wallet size={20} /><span className="grow">{tr('محفظة الوكالة', 'Agency wallet')}<small className="muted" style={{ display: 'block' }}>{tr('الرصيد', 'Balance')}: <b className="num">{money(agency!.walletBalance)}</b></small></span></label>
              )}
              {methods.map(([id, Icon, ar, en]) => (
                <label key={id} data-on={pay === id}><input type="radio" name="pay" checked={pay === id} onChange={() => setPay(id)} /><Icon size={20} /><span className="grow">{lang === 'ar' ? ar : en}</span></label>
              ))}
            </div>
            <p className="muted small row" style={{ gap: '.4rem' }}><Lock size={14} />{tr('نسخة تجريبية: لا يتم سحب أي مبلغ فعلي.', 'Demo build: no real payment is taken.')}</p>
          </section>
          <button className="btn btn-primary btn-block" style={{ minHeight: 52 }} disabled={busy}>{busy ? tr('جارٍ التأكيد…', 'Confirming…') : `${tr('تأكيد الحجز', 'Confirm booking')} · ${money(total)}`}</button>
        </form>

        <aside className="co-side panel">
          <div className="panel-pad">
            <h3 className="row" style={{ gap: '.5rem', marginBottom: '.9rem' }}>{draft.kind === 'flight' ? <Plane size={19} /> : <BedDouble size={19} />}{tr('ملخص الحجز', 'Booking summary')}</h3>
            {draft.kind === 'flight' ? (
              <div className="stack" style={{ gap: '.7rem' }}>
                {[draft.offer.outbound, draft.offer.inbound].filter(Boolean).map((l) => (
                  <div key={l!.flightNo + l!.departAt} className="sum-leg">
                    <b>{city(l!.from)} {lang === 'ar' ? '←' : '→'} {city(l!.to)}</b>
                    <span className="muted small">{date(l!.departAt.slice(0, 10), 'day')} · <span className="num ltr">{time(l!.departAt)}–{time(l!.arriveAt)}</span></span>
                    <span className="muted small">{pick(draft.offer.airline, 'name')} · {dur(l!.durationMin, lang)} · {l!.stops ? tr('توقف واحد', '1 stop') : tr('مباشرة', 'Direct')}</span>
                  </div>
                ))}
                <span className="muted small">{draft.query.adults} {tr('بالغ', 'adults')}{draft.query.children ? `, ${draft.query.children} ${tr('طفل', 'children')}` : ''}{draft.query.infants ? `, ${draft.query.infants} ${tr('رضيع', 'infants')}` : ''}</span>
              </div>
            ) : (
              <div className="stack" style={{ gap: '.4rem' }}>
                <b>{pick(draft.hotel, 'name')}</b>
                <span className="muted small">{pick(draft.room, 'name')} · {draft.query.rooms} {tr('غرفة', 'room')}</span>
                <span className="muted small">{date(draft.query.checkIn, 'day')} – {date(draft.query.checkOut, 'day')} ({draft.room.nights} {tr('ليالٍ', 'nights')})</span>
                <span className="muted small">{draft.room.refundable ? tr('إلغاء مجاني', 'Free cancellation') : tr('غير قابل للاسترداد', 'Non-refundable')}</span>
              </div>
            )}
          </div>
          <div className="sum-total">
            {publicTotal > total && <div className="row between small"><span className="muted">{tr('السعر العام', 'Public price')}</span><s className="num muted">{money(publicTotal)}</s></div>}
            {publicTotal > total && <div className="row between small"><span className="muted">{tr('خصم الوكالة', 'Agency discount')}</span><span className="num" style={{ color: 'var(--ok)' }}>−{money(publicTotal - total)}</span></div>}
            <div className="row between"><b>{tr('الإجمالي', 'Total')}</b><b className="num" style={{ fontSize: '1.4rem' }}>{money(total)}</b></div>
            <small className="muted">{tr('شامل الضرائب والرسوم', 'Taxes and fees included')}</small>
          </div>
        </aside>
      </div>
      <div className="container" style={{ marginTop: '1rem' }}><Link to="/" className="link-more small">{tr('إلغاء والعودة للرئيسية', 'Cancel and return home')}</Link></div>
    </div>
  );
}
