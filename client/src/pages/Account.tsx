import { useState, type FormEvent } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Ticket } from 'lucide-react';
import { api, qs, useAsync } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import type { Booking } from '../lib/types';
import { useToast } from '../components/ui';

export function StatusBadge({ s }: { s: Booking['status'] }) {
  const { tr } = useI18n();
  const m = ({ confirmed: ['badge-ok', tr('مؤكد', 'Confirmed')], ticketed: ['badge-ok', tr('صدرت التذكرة', 'Ticketed')], pending: ['badge-warn', tr('معلّق', 'Pending')], cancelled: ['badge-danger', tr('ملغى', 'Cancelled')] } as Record<string, [string, string]>)[s] ?? ['badge-warn', s];
  return <span className={`badge ${m[0]}`}>{m[1]}</span>;
}

export default function Account() {
  const { tr, pick, money, date, err } = useI18n();
  const { user } = useAuth();
  const nav = useNavigate();
  const { toast } = useToast();
  const { data, loading, reload } = useAsync(() => (user ? api.get<Booking[]>('/bookings') : Promise.resolve([] as Booking[])), [user?.id]);
  const [t, setT] = useState({ ref: '', email: '' });
  const track = (e: FormEvent) => { e.preventDefault(); nav(`/booking/${t.ref.trim().toUpperCase()}?${qs({ email: t.email.trim() })}`); };
  const cancel = async (ref: string) => {
    if (!window.confirm(tr('إلغاء هذا الحجز؟', 'Cancel this booking?'))) return;
    try { await api.post(`/bookings/${ref}/cancel`); toast(tr('تم الإلغاء', 'Booking cancelled')); reload(); } catch (x) { toast(err(x), true); }
  };
  return (
    <div className="page"><div className="container" style={{ paddingBlock: '2rem', maxWidth: 900 }}>
      <h1 style={{ marginBottom: '1.25rem' }}>{user ? tr('حجوزاتي', 'My bookings') : tr('تتبّع الحجز', 'Track a booking')}</h1>
      {!user && (
        <form className="panel panel-pad form-grid" onSubmit={track} style={{ marginBottom: '1.5rem' }}>
          <div className="field"><label htmlFor="r">{tr('رقم الحجز', 'Booking reference')}</label><input id="r" dir="ltr" placeholder="RHL-XXXXXXXX" value={t.ref} onChange={(e) => setT({ ...t, ref: e.target.value })} required /></div>
          <div className="field"><label htmlFor="m">{tr('البريد المستخدم عند الحجز', 'Email used at checkout')}</label><input id="m" type="email" dir="ltr" value={t.email} onChange={(e) => setT({ ...t, email: e.target.value })} required /></div>
          <div className="full row between wrap"><span className="muted small">{tr('أو', 'Or')} <Link className="link-more" to="/login?next=/account/bookings">{tr('سجّل الدخول لعرض كل حجوزاتك', 'sign in to see all your bookings')}</Link></span><button className="btn btn-primary">{tr('تتبّع', 'Track')}</button></div>
        </form>
      )}
      {user && (
        <div className="panel">
          {loading && !data ? <div className="skel" style={{ height: 160 }} /> : !data?.length ? (
            <div className="empty"><Ticket size={32} /><h3>{tr('لا توجد حجوزات بعد', 'No bookings yet')}</h3><Link className="btn btn-primary" to="/flights">{tr('ابحث عن رحلة', 'Search flights')}</Link></div>
          ) : (
            <div className="tbl-wrap"><table className="tbl">
              <thead><tr><th>{tr('المرجع', 'Reference')}</th><th>{tr('الحجز', 'Booking')}</th><th>{tr('التاريخ', 'Date')}</th><th>{tr('الإجمالي', 'Total')}</th><th>{tr('الحالة', 'Status')}</th><th /></tr></thead>
              <tbody>{data.map((b) => (
                <tr key={b.ref}>
                  <td><Link className="link-more ltr" to={`/booking/${b.ref}`}>{b.ref}</Link></td>
                  <td><b>{pick(b.summary, 'title')}</b><div className="muted small">{pick(b.summary, 'subtitle')}</div></td>
                  <td>{date(b.summary.date)}</td><td className="num">{money(b.total)}</td><td><StatusBadge s={b.status} /></td>
                  <td>{b.status === 'confirmed' && <button className="btn btn-ghost btn-sm" onClick={() => cancel(b.ref)}>{tr('إلغاء', 'Cancel')}</button>}</td>
                </tr>))}
              </tbody>
            </table></div>
          )}
        </div>
      )}
    </div></div>
  );
}
