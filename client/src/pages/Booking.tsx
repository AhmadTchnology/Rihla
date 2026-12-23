import { Link, useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Clock, Printer, XCircle } from 'lucide-react';
import { api, qs, useAsync } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { loadReceipt } from '../lib/draft';
import { getFly4allBooking } from '../lib/fly4all';
import type { Booking } from '../lib/types';

export function BookingCard({ b }: { b: Booking }) {
  const { tr, pick, money, date } = useI18n();
  const st = { confirmed: ['badge-ok', tr('مؤكد', 'Confirmed')], pending: ['badge-warn', tr('بانتظار الدفع', 'Awaiting payment')], cancelled: ['badge-danger', tr('ملغى', 'Cancelled')] }[b.status];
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

function fromFly4all(x: any): Booking {
  const o = x.offer || {};
  return {
    ref: x.reference,
    kind: 'flight',
    status: x.status || 'confirmed',
    createdAt: x.createdAt,
    total: Number(x.finalPrice),
    publicTotal: Number(x.finalPrice),
    summary: {
      titleEn: `${o.from || ''} → ${o.to || ''} · ${o.airline || 'Flight'}`,
      titleAr: `${o.from || ''} → ${o.to || ''} · ${o.airline || 'رحلة'}`,
      subtitleEn: (o.flightNumbers || []).join(', '),
      subtitleAr: (o.flightNumbers || []).join(', '),
      date: (o.departAt || '').slice(0, 10) || x.createdAt?.slice(0, 10) || '',
    },
    passengers: (x.passengers || []).map((p: any) => ({ type: 'adult', firstName: p.firstName, lastName: p.lastName, passport: p.passport, dob: p.dob })),
    contact: x.contact || { email: '', phone: '' },
    payment: x.payment || 'card',
  };
}

export default function BookingPage() {
  const { ref = '' } = useParams();
  const [sp] = useSearchParams();
  const { tr } = useI18n();
  const local = loadReceipt(ref);
  const email = sp.get('email') ?? '';
  const { data, error } = useAsync(async () => {
    if (local) return local;
    // Prefer Fly4all real booking lookup (public by ref).
    try { return fromFly4all(await getFly4allBooking(ref)); } catch { /* fall back */ }
    return api.get<Booking>(`/bookings/track?${qs({ ref, email })}`);
  }, [ref, email]);
  const b = data;
  return (
    <div className="page"><div className="container" style={{ maxWidth: 680, paddingBlock: '2rem' }}>
      {error && <div className="alert alert-err">{tr('لم نجد هذا الحجز.', 'We could not find this booking.')} <Link to="/account/bookings" className="link-more">{tr('تتبّع حجز', 'Track a booking')}</Link></div>}
      {b && (
        <div className="stack">
          <div className="receipt-head">
            {b.status === 'confirmed' ? <CheckCircle2 size={40} color="var(--ok)" /> : b.status === 'pending' ? <Clock size={40} color="var(--warn)" /> : <XCircle size={40} color="var(--danger)" />}
            <h1>{b.status === 'confirmed' ? tr('تم تأكيد حجزك', 'Your booking is confirmed') : b.status === 'pending' ? tr('تم استلام حجزك', 'Booking received') : tr('هذا الحجز ملغى', 'This booking is cancelled')}</h1>
            <p className="muted">{tr(`أرسلنا التفاصيل إلى ${b.contact.email}`, `We sent the details to ${b.contact.email}`)}</p>
          </div>
          <BookingCard b={b} />
          {b.status === 'pending' && <div className="alert alert-warn">{tr('ادفع في أحد مكاتبنا خلال 24 ساعة ليتأكد الحجز.', 'Pay at one of our offices within 24 hours to confirm the booking.')}</div>}
          <div className="row wrap"><button className="btn btn-outline" onClick={() => window.print()}><Printer size={18} />{tr('طباعة', 'Print')}</button><Link to="/" className="btn btn-primary">{tr('الرئيسية', 'Home')}</Link></div>
        </div>
      )}
    </div></div>
  );
}
