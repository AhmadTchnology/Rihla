import { useMemo, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Plane, Wallet, Landmark, CreditCard, Smartphone, Building2, Lock } from 'lucide-react';
import { useI18n, time, dur } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { loadDraft, saveReceipt } from '../lib/draft';
import { bookFly4allOffer } from '../lib/fly4all';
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
    const q = draft.kind === 'flight' ? draft.query : null;
    if (!q) return [];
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
  if (draft.kind !== 'flight') return <Navigate to="/" replace />; // hotels have no data source yet
  const total = draft.offer.price;
  const publicTotal = draft.offer.publicPrice;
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
      // Real Fly4all booking (server recomputes price from DB + current markup).
      const result = await bookFly4allOffer({
        offerId: draft.offer.id,
        passengers: passengers.map((p) => ({
          title: 'MR',
          firstName: p.firstName.trim(),
          lastName: p.lastName.trim(),
          dob: p.dob || '',
          passport: p.passport || '',
          nationality: '',
        })),
        contact: {
          name: passengers[0] ? `${passengers[0].firstName} ${passengers[0].lastName}`.trim() : (user?.name || contact.email),
          email: contact.email.trim(),
          phone: contact.phone.trim(),
        },
        payment: pay,
      });
      const b: Booking = {
        ref: result.booking.reference,
        kind: 'flight',
        status: (result.booking.status as Booking['status']) || 'confirmed',
        createdAt: result.booking.createdAt,
        userId: user?.id,
        total: result.booking.finalPrice,
        publicTotal: result.booking.finalPrice,
        summary: {
          titleEn: `${draft.offer.outbound.from} → ${draft.offer.outbound.to} · ${draft.offer.airline.nameEn}`,
          titleAr: `${draft.offer.outbound.from} → ${draft.offer.outbound.to} · ${draft.offer.airline.nameAr}`,
          subtitleEn: `${draft.offer.outbound.flightNo}${draft.offer.inbound ? ` / ${draft.offer.inbound.flightNo}` : ''}`,
          subtitleAr: `${draft.offer.outbound.flightNo}${draft.offer.inbound ? ` / ${draft.offer.inbound.flightNo}` : ''}`,
          date: draft.query.date,
        },
        passengers,
        contact: { email: contact.email.trim(), phone: contact.phone.trim() },
        payment: pay,
      };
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
            <h3>{tr('بيانات المسافرين', 'Traveler details')}</h3>
            <p className="muted small">{tr('اكتب الأسماء كما في جواز السفر بالأحرف اللاتينية.', 'Enter names exactly as in the passport, in Latin letters.')}</p>
            {pax.map((p, i) => (
              <fieldset className="pax-form" key={i}>
                <legend>{label[p.type]} {pax.filter((x) => x.type === p.type).length > 1 ? pax.slice(0, i + 1).filter((x) => x.type === p.type).length : ''}</legend>
                <div className="form-grid">
                  <div className="field"><label htmlFor={`f${i}`}>{tr('الاسم الأول', 'First name')}</label><input id={`f${i}`} dir="auto" autoComplete="given-name" value={p.firstName} onChange={(e) => set(i, 'firstName', e.target.value)} {...inv(`f${i}`)} /></div>
                  <div className="field"><label htmlFor={`l${i}`}>{tr('اسم العائلة', 'Last name')}</label><input id={`l${i}`} dir="auto" autoComplete="family-name" value={p.lastName} onChange={(e) => set(i, 'lastName', e.target.value)} {...inv(`l${i}`)} /></div>
                  <>
                    <div className="field"><label htmlFor={`d${i}`}>{tr('تاريخ الميلاد', 'Date of birth')}</label><input id={`d${i}`} type="date" value={p.dob} onChange={(e) => set(i, 'dob', e.target.value)} /></div>
                    <div className="field"><label htmlFor={`p${i}`}>{tr('رقم جواز السفر', 'Passport number')}</label><input id={`p${i}`} className="ltr" dir="ltr" value={p.passport} onChange={(e) => set(i, 'passport', e.target.value)} {...inv(`p${i}`)} /></div>
                  </>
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
            <h3 className="row" style={{ gap: '.5rem', marginBottom: '.9rem' }}><Plane size={19} />{tr('ملخص الحجز', 'Booking summary')}</h3>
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
