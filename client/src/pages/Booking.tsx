import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Plane, Printer, Ticket, XCircle } from 'lucide-react';
import { ApiError, useAsync } from '../lib/api';
import { useI18n, time, dur } from '../lib/i18n';
import { FlightDetails } from '../components/FlightDetails';
import { loadReceipt } from '../lib/draft';
import { trackBooking } from '../lib/flights';
import { useAirports } from '../lib/meta';
import type { Booking, BookingLegView, BookingView } from '../lib/types';

const STATUS = (tr: (ar: string, en: string) => string) => ({
  confirmed: ['badge-ok', tr('مؤكد', 'Confirmed')],
  ticketed: ['badge-ok', tr('صدرت التذكرة', 'Ticketed')],
  pending: ['badge-warn', tr('بانتظار الدفع', 'Awaiting payment')],
  cancelled: ['badge-danger', tr('ملغى', 'Cancelled')],
}) as Record<string, [string, string]>;

/** Compact card used in lists (account, agency and admin dashboards). */
export function BookingCard({ b }: { b: Booking }) {
  const { tr, pick, money, date } = useI18n();
  const st = STATUS(tr)[b.status] ?? STATUS(tr).confirmed;
  return (
    <div className="panel panel-pad stack">
      <div className="row between wrap"><div><div className="muted small">{tr('رقم الحجز', 'Booking reference')}</div><b className="ref ltr">{b.ref}</b></div><span className={`badge ${st[0]}`}>{st[1]}</span></div>
      <div><b>{pick(b.summary, 'title')}</b><p className="muted">{pick(b.summary, 'subtitle')}</p><p className="muted small">{date(b.summary.date, 'long')}</p></div>
      <div>
        <div className="muted small">{tr('المسافرون', 'Travelers')}</div>
        {b.passengers.map((p, i) => <div key={i}>{p.firstName} {p.lastName}</div>)}
      </div>
      <div className="row between"><span className="muted">{tr('الإجمالي', 'Total')}</span><b className="num">{money(b.total)}</b></div>
    </div>
  );
}

function Leg({ leg, title }: { leg: BookingLegView; title: string }) {
  const { tr, lang, pick, date } = useI18n();
  const airports = useAirports();
  const city = (c: string) => { const a = airports.find((x) => x.code === c); return a ? pick(a, 'city') : c; };
  const stops = leg.stops ?? 0;
  return (
    <div className="sum-leg">
      <span className="muted small row" style={{ gap: '.35rem' }}><Plane size={14} />{title}</span>
      <b>{city(leg.from)} {lang === 'ar' ? '←' : '→'} {city(leg.to)}</b>
      <span className="muted small">{date(leg.departDate, 'long')} · <span className="num ltr">{time(leg.departAt)}–{time(leg.arriveAt)}</span></span>
      <span className="muted small">{leg.airline} {leg.flightNumbers.join(', ')} {dur(leg.durationMinutes, lang) && `· ${dur(leg.durationMinutes, lang)}`} · {stops === 0 ? tr('مباشرة', 'Direct') : `${stops} ${tr('توقف', stops === 1 ? 'stop' : 'stops')}${leg.via.length ? ` (${leg.via.join(', ')})` : ''}`}</span>
      {leg.baggage && <span className="muted small">{tr('الأمتعة', 'Baggage')}: <span className="ltr">{leg.baggage}</span></span>}
      <FlightDetails segments={leg.segments} />
    </div>
  );
}

function BookingDetails({ b }: { b: BookingView }) {
  const { tr, money } = useI18n();
  const st = STATUS(tr)[b.status];
  const label = { adult: tr('بالغ', 'Adult'), child: tr('طفل', 'Child'), infant: tr('رضيع', 'Infant') };
  const pay: Record<string, string> = {
    office: tr('الدفع في المكتب', 'Pay at our office'), bank: tr('تحويل مصرفي', 'Bank transfer'), zaincash: 'ZainCash', qicard: 'Qi Card', fastpay: 'FastPay', wallet: tr('محفظة الوكالة', 'Agency wallet'),
  };
  return (
    <div className="panel panel-pad stack">
      <div className="row between wrap"><div><div className="muted small">{tr('رقم الحجز', 'Booking reference')}</div><b className="ref ltr">{b.ref}</b></div><span className={`badge ${st[0]}`}>{st[1]}</span></div>
      {!!b.pnrs?.length && <div className="row between"><span className="muted">{tr('رمز الحجز لدى شركة الطيران (PNR)', 'Airline booking code (PNR)')}</span><b className="ltr">{b.pnrs.join(', ')}</b></div>}
      {!!b.etickets?.length && <div className="row between"><span className="muted">{tr('أرقام التذاكر الإلكترونية', 'E-ticket numbers')}</span><b className="ltr">{b.etickets.join(', ')}</b></div>}
      {b.needsAttention && <div className="alert alert-err">{tr('توجد مشكلة في إصدار إحدى الرحلات. سيتصل بك فريقنا.', 'There is a problem issuing one of your flights. Our team will contact you.')}</div>}
      <Leg leg={b.outbound} title={b.inbound ? tr('الذهاب', 'Outbound') : tr('الرحلة', 'Flight')} />
      {b.inbound && <Leg leg={b.inbound} title={tr('العودة', 'Return')} />}
      <div>
        <div className="muted small">{tr('المسافرون', 'Travelers')}</div>
        {b.passengers.map((p, i) => <div key={i}>{p.title} {p.firstName} {p.lastName} <span className="muted small">· {label[p.type]} · <span className="ltr">{p.passport}</span></span></div>)}
      </div>
      <div className="row between"><span className="muted">{tr('طريقة الدفع', 'Payment')}</span><span>{pay[b.payment] ?? b.payment}</span></div>
      <div className="row between"><span className="muted">{tr('الإجمالي', 'Total')}</span><b className="num">{money(b.total)}</b></div>
    </div>
  );
}

export default function BookingPage() {
  const { ref = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const { tr, err } = useI18n();
  const email = sp.get('email') ?? '';
  const [typed, setTyped] = useState('');
  const local = loadReceipt(ref);
  const { data, error, loading } = useAsync<BookingView | null>(async () => {
    // Always ask the server, so status, PNR and e-tickets are current. The receipt covers a failed lookup.
    try { return await trackBooking(ref, email || local?.contact.email); }
    catch (e) {
      if (local) return local;
      if (e instanceof ApiError && e.status === 404 && !email) return null;
      throw e;
    }
  }, [ref, email]);

  const b = data;
  const just = !!local;
  return (
    <div className="page"><div className="container" style={{ maxWidth: 680, paddingBlock: '2rem' }}>
      {error && <div className="alert alert-err">{err(error)} <Link to="/account/bookings" className="link-more">{tr('تتبّع حجز', 'Track a booking')}</Link></div>}
      {!loading && !error && !b && (
        <form className="panel panel-pad stack" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) setSp({ email: typed.trim() }); }}>
          <h2>{tr('أدخل بريدك لعرض الحجز', 'Enter your email to view this booking')}</h2>
          <p className="muted small">{tr('نستخدم البريد الذي حجزت به للتحقق من هويتك.', 'We use the email you booked with to verify it is you.')}</p>
          <div className="field"><label htmlFor="bem">{tr('البريد الإلكتروني', 'Email')}</label><input id="bem" type="email" dir="ltr" value={typed} onChange={(e) => setTyped(e.target.value)} /></div>
          <button className="btn btn-primary">{tr('عرض الحجز', 'View booking')}</button>
        </form>
      )}
      {b && (
        <div className="stack">
          <div className="receipt-head">
            {b.status === 'cancelled' ? <XCircle size={40} color="var(--danger)" /> : b.status === 'ticketed' ? <Ticket size={40} color="var(--ok)" /> : <CheckCircle2 size={40} color="var(--ok)" />}
            <h1>{b.status === 'cancelled' ? tr('هذا الحجز ملغى', 'This booking is cancelled') : b.status === 'ticketed' ? tr('صدرت تذاكرك', 'Your tickets are issued') : tr('تم تأكيد حجزك', 'Your booking is confirmed')}</h1>
            {b.status === 'confirmed' && <p className="muted">{just ? tr(`احتفظ برقم الحجز. سيتصل بك فريقنا على ${b.contact.phone} لترتيب الدفع وإصدار التذاكر.`, `Keep your reference. Our team will call ${b.contact.phone} to arrange payment and issue your tickets.`) : tr('سيتواصل معك فريقنا لترتيب الدفع وإصدار التذاكر.', 'Our team will contact you to arrange payment and issue your tickets.')}</p>}
          </div>
          <BookingDetails b={b} />
          <p className="muted small">{tr('يمكنك متابعة هذا الحجز في أي وقت برقم الحجز وبريدك الإلكتروني.', 'You can follow this booking anytime with the reference and your email.')}</p>
          <div className="row wrap"><button className="btn btn-outline" onClick={() => window.print()}><Printer size={18} />{tr('طباعة', 'Print')}</button><Link to="/" className="btn btn-primary">{tr('الرئيسية', 'Home')}</Link></div>
        </div>
      )}
    </div></div>
  );
}
