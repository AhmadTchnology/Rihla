import { useEffect, useState, type FormEvent } from 'react';
import { Check, AlertTriangle } from 'lucide-react';
import { api, useAsync } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { Modal, useToast } from '../components/ui';
import { BookingsTable, PageTitle, Stat, TxTable } from './shared';
import { Link } from 'react-router-dom';
import type { Agency, Booking, User, WalletTx } from '../lib/types';

interface Overview {
  totals: { bookings: number; revenue: number; activeAgencies: number; pendingAgencies: number; openRequests: number; pendingTopups: number; unsentEmails: number };
  days: { date: string; bookings: number; revenue: number }[]; recent: Booking[]; pending: Agency[];
}

export function AdminOverview() {
  const { tr, money, date, err } = useI18n();
  const { toast } = useToast();
  const { data, reload } = useAsync(() => api.get<Overview>('/admin/overview'), []);
  if (!data) return <div className="skel" style={{ height: 300 }} />;
  const max = Math.max(1, ...data.days.map((d) => d.bookings));
  const approve = async (a: Agency) => {
    try { await api.patch(`/admin/agencies/${a.id}`, { status: 'active', discountPct: 3 }); toast(tr('تم تفعيل الوكالة بخصم 3%', 'Agency activated with a 3% discount')); reload(); } catch (x) { toast(err(x), true); }
  };
  return (
    <>
      <PageTitle title={tr('نظرة عامة', 'Overview')} />
      {data.totals.unsentEmails > 0 && (
        <div className="alert alert-err" role="alert" style={{ marginBottom: '1rem' }}><AlertTriangle size={16} style={{ verticalAlign: '-3px' }} /> {tr(`${data.totals.unsentEmails} حجز لم يصلك إشعاره بالبريد. افتح الحجوزات وأعد الإرسال، وتحقق من إعدادات البريد.`, `${data.totals.unsentEmails} booking(s) have not been emailed to you yet. Open Bookings to resend, and check the email settings.`)} <Link className="link-more" to="/admin/bookings">{tr('الحجوزات', 'Bookings')}</Link></div>
      )}
      {data.totals.pendingTopups > 0 && (
        <div className="alert alert-warn" style={{ marginBottom: '1rem' }}>{tr(`${data.totals.pendingTopups} طلب شحن محفظة بانتظار التأكيد.`, `${data.totals.pendingTopups} wallet top-up request(s) waiting for confirmation.`)} <Link className="link-more" to="/admin/agencies">{tr('الوكالات', 'Agencies')}</Link></div>
      )}
      <div className="stats">
        <Stat label={tr('الحجوزات', 'Bookings')} value={data.totals.bookings} />
        <Stat label={tr('الإيرادات', 'Revenue')} value={money(data.totals.revenue)} />
        <Stat label={tr('وكالات فعّالة', 'Active agencies')} value={data.totals.activeAgencies} />
        <Stat label={tr('طلبات وكالات معلّقة', 'Pending agencies')} value={data.totals.pendingAgencies} tone={data.totals.pendingAgencies ? 'lime' : undefined} />
      </div>
      <div className="dash-cols">
        <section className="panel panel-pad">
          <h3>{tr('الحجوزات في آخر 14 يوماً', 'Bookings, last 14 days')}</h3>
          <div className="bars" role="img" aria-label={tr('رسم بياني للحجوزات اليومية', 'Daily bookings chart')}>
            {data.days.map((d) => (
              <div key={d.date} className="bar-col" title={`${date(d.date)}: ${d.bookings}`}>
                <span className="num small">{d.bookings || ''}</span>
                <i style={{ height: `${(d.bookings / max) * 100}%` }} />
                <small className="muted">{d.date.slice(8)}</small>
              </div>
            ))}
          </div>
        </section>
        <section className="panel panel-pad stack">
          <h3>{tr('طلبات تسجيل الوكالات', 'Agency requests')}</h3>
          {!data.pending.length && <p className="muted small">{tr('لا توجد طلبات معلّقة.', 'Nothing waiting for review.')}</p>}
          {data.pending.map((a) => (
            <div key={a.id} className="row between"><div><b>{a.name}</b><div className="muted small">{a.city} · {a.licenseNo}</div></div>
              <button className="btn btn-primary btn-sm" onClick={() => approve(a)}><Check size={15} />{tr('تفعيل', 'Approve')}</button></div>
          ))}
        </section>
      </div>
      <section className="panel"><div className="panel-pad"><h3>{tr('أحدث الحجوزات', 'Latest bookings')}</h3></div><BookingsTable rows={data.recent} showAgency /></section>
    </>
  );
}

export function AdminPricing() {
  const { tr, money, err } = useI18n();
  const { toast } = useToast();
  const [s, setS] = useState({ flightsAdjustPct: 0, hotelsAdjustPct: 0, usdToIqd: 1310 });
  const [busy, setBusy] = useState(false);
  const { data: agencies } = useAsync(() => api.get<Agency[]>('/admin/agencies'), []);
  useEffect(() => { void api.get<typeof s>('/admin/pricing').then(setS); }, []);
  const save = async () => {
    setBusy(true);
    try { await api.put('/admin/pricing', s); toast(tr('تم حفظ قواعد التسعير', 'Pricing rules saved')); } catch (x) { toast(err(x), true); }
    setBusy(false);
  };
  const row = (label: string, k: 'flightsAdjustPct' | 'hotelsAdjustPct') => (
    <div className="panel panel-pad stack">
      <div className="row between"><h3>{label}</h3><span className="badge badge-teal num">{s[k] > 0 ? '+' : ''}{s[k]}%</span></div>
      <div className="row" style={{ gap: '1rem' }}>
        <input type="range" min={-30} max={50} step={1} value={s[k]} onChange={(e) => setS({ ...s, [k]: Number(e.target.value) })} style={{ flex: 1, accentColor: 'var(--teal)' }} aria-label={label} />
        <div className="field" style={{ width: 96 }}><input type="number" min={-50} max={100} value={s[k]} onChange={(e) => setS({ ...s, [k]: Number(e.target.value) })} aria-label={label} /></div>
      </div>
      <p className="muted small">{tr('قيمة سالبة تخفّض السعر العام، وموجبة ترفعه.', 'Negative lowers the public price, positive raises it.')}</p>
    </div>
  );
  const sample = 100;
  const pub = (k: 'flightsAdjustPct' | 'hotelsAdjustPct') => sample * (1 + s[k] / 100);
  return (
    <>
      <PageTitle title={tr('التسعير', 'Pricing')} action={<button className="btn btn-primary" onClick={save} disabled={busy}>{tr('حفظ', 'Save')}</button>} />
      <p className="muted" style={{ marginBottom: '1rem', maxWidth: '64ch' }}>{tr('التعديل يُطبَّق على سعر المزوّد قبل عرضه. خصم كل وكالة يُحسب بعد ذلك على السعر العام.', 'The adjustment applies to the provider price before it is shown. Each agency discount is then taken off the public price.')}</p>
      <div className="dash-cols">{row(tr('أسعار الطيران', 'Flight prices'), 'flightsAdjustPct')}{row(tr('أسعار الفنادق (قريباً)', 'Hotel prices (coming soon)'), 'hotelsAdjustPct')}</div>
      <section className="panel panel-pad stack" style={{ marginTop: '1rem' }}>
        <h3>{tr('سعر الدولار بالدينار العراقي', 'USD to IQD rate')}</h3>
        <div className="field" style={{ maxWidth: 220 }}><label htmlFor="iqd">{tr('1 دولار =', '1 USD =')}</label><input id="iqd" type="number" min={500} max={5000} step={5} value={s.usdToIqd} onChange={(e) => setS({ ...s, usdToIqd: Number(e.target.value) })} /></div>
        <p className="muted small">{tr('يُستخدم لعرض الأسعار بالدينار فقط. المبلغ المحاسَب عليه بالدولار.', 'Used only to display prices in dinars. The amount charged is in USD.')}</p>
      </section>
      <section className="panel" style={{ marginTop: '1rem' }}>
        <div className="panel-pad"><h3>{tr('معاينة: سعر مزوّد 100$', 'Preview: a $100 provider price')}</h3></div>
        <div className="tbl-wrap"><table className="tbl">
          <thead><tr><th>{tr('الجهة', 'Channel')}</th><th>{tr('خصم', 'Discount')}</th><th>{tr('طيران', 'Flight')}</th><th>{tr('فندق', 'Hotel')}</th></tr></thead>
          <tbody>
            <tr><td>{tr('السعر العام', 'Public')}</td><td>—</td><td className="num">{money(pub('flightsAdjustPct'))}</td><td className="num">{money(pub('hotelsAdjustPct'))}</td></tr>
            {(agencies ?? []).filter((a) => a.status === 'active').map((a) => (
              <tr key={a.id}><td>{a.name}</td><td className="num">{a.discountPct}%</td><td className="num">{money(pub('flightsAdjustPct') * (1 - a.discountPct / 100))}</td><td className="num">{money(pub('hotelsAdjustPct') * (1 - a.discountPct / 100))}</td></tr>
            ))}
          </tbody>
        </table></div>
      </section>
      <FareData />
    </>
  );
}

interface FareStatus {
  live: boolean; schedule: boolean; emailChannel: 'smtp' | 'n8n' | 'none'; adminNotifyEmail: boolean; unsentBookingEmails: number;
  recentRuns: Array<{ route: string; depart_date: string | null; status: string; offers_count: number; total_flights: number | null; complete: boolean | null; error: string | null; started_at: string }>;
}
interface WatchRoute { from: string; to: string; daysAhead: number[]; active: boolean }

function FareData() {
  const { tr, err } = useI18n();
  const { toast } = useToast();
  const { data: st } = useAsync(() => api.get<FareStatus>('/fly4all/status'), []);
  const { data: routes, reload } = useAsync(() => api.get<{ routes: WatchRoute[] }>('/fly4all/watch-routes'), []);
  const [f, setF] = useState({ from: 'BGW', to: 'IST', days: '14,30,60' });
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); reload(); } catch (x) { toast(err(x), true); } };
  const ok = (b: boolean, good: string, bad: string) => <span className={`badge ${b ? 'badge-ok' : 'badge-danger'}`}>{b ? good : bad}</span>;
  return (
    <section className="panel panel-pad stack" style={{ marginTop: '1rem' }}>
      <h3>{tr('بيانات الأسعار والإشعارات', 'Fare data and notifications')}</h3>
      {st && (
        <div className="row wrap" style={{ gap: '.5rem' }}>
          {ok(st.live, tr('بحث مباشر: يعمل', 'Live search: on'), tr('بحث مباشر: متوقف', 'Live search: off'))}
          {ok(st.schedule, tr('تحديث مجدول: يعمل', 'Scheduled refresh: on'), tr('تحديث مجدول: متوقف', 'Scheduled refresh: off'))}
          {ok(st.emailChannel !== 'none' && st.adminNotifyEmail, tr('إشعارات البريد: جاهزة', 'Email alerts: ready'), tr('إشعارات البريد: غير مضبوطة', 'Email alerts: not configured'))}
        </div>
      )}
      {st && st.emailChannel === 'none' && <div className="alert alert-err">{tr('لن تصلك إيميلات الحجوزات. اضبط SMTP_HOST أو N8N_BOOKING_WEBHOOK_URL مع ADMIN_NOTIFY_EMAIL على الخادم.', 'You will NOT receive booking emails. Set SMTP_HOST or N8N_BOOKING_WEBHOOK_URL together with ADMIN_NOTIFY_EMAIL on the server.')}</div>}
      <h4>{tr('المسارات التي تُحدَّث تلقائياً', 'Routes refreshed automatically')}</h4>
      <div className="tbl-wrap"><table className="tbl"><tbody>
        {(routes?.routes ?? []).map((r) => (
          <tr key={`${r.from}${r.to}`}><td><b className="ltr">{r.from} → {r.to}</b></td><td className="small">{tr('بعد', 'in')} {r.daysAhead.join(', ')} {tr('يوم', 'days')}</td>
            <td><button className="btn btn-outline btn-sm" onClick={() => act(() => api.patch(`/fly4all/watch-routes/${r.from}/${r.to}`, { active: !r.active }))}>{r.active ? tr('إيقاف', 'Pause') : tr('تشغيل', 'Resume')}</button>{' '}
              <button className="btn btn-ghost btn-sm" onClick={() => act(() => api.del(`/fly4all/watch-routes/${r.from}/${r.to}`))}>{tr('حذف', 'Remove')}</button></td></tr>
        ))}
        {!routes?.routes.length && <tr><td className="muted">{tr('لا توجد مسارات.', 'No routes yet.')}</td></tr>}
      </tbody></table></div>
      <form className="row wrap" style={{ alignItems: 'flex-end' }} onSubmit={(e: FormEvent) => { e.preventDefault(); void act(() => api.post('/fly4all/watch-routes', { from: f.from.toUpperCase(), to: f.to.toUpperCase(), daysAhead: f.days.split(',').map((x) => Number(x.trim())).filter(Boolean) })); }}>
        <div className="field" style={{ width: 90 }}><label htmlFor="wf">{tr('من', 'From')}</label><input id="wf" dir="ltr" maxLength={3} value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></div>
        <div className="field" style={{ width: 90 }}><label htmlFor="wt">{tr('إلى', 'To')}</label><input id="wt" dir="ltr" maxLength={3} value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></div>
        <div className="field grow"><label htmlFor="wd">{tr('بعد كم يوم', 'Days ahead')}</label><input id="wd" dir="ltr" value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })} /></div>
        <button className="btn btn-outline">{tr('إضافة مسار', 'Add route')}</button>
      </form>
      {!!st?.recentRuns.length && (
        <>
          <h4>{tr('آخر عمليات الجلب', 'Latest fare fetches')}</h4>
          <div className="tbl-wrap"><table className="tbl"><tbody>
            {st.recentRuns.slice(0, 10).map((r, i) => (
              <tr key={i}><td className="ltr small">{r.route} · {r.depart_date}</td><td><span className={`badge ${r.status === 'ok' ? 'badge-ok' : 'badge-danger'}`}>{r.status}</span></td>
                <td className="small">{r.offers_count}{r.total_flights != null && r.total_flights !== r.offers_count ? ` / ${r.total_flights}` : ''} {tr('رحلة', 'flights')}{r.complete === false ? ` · ${tr('جزئي', 'partial')}` : ''}</td><td className="small muted">{r.error ?? ''}</td></tr>
            ))}
          </tbody></table></div>
        </>
      )}
    </section>
  );
}

export function AdminAgencies() {
  const { tr, money, date, err } = useI18n();
  const { toast } = useToast();
  const { data, reload } = useAsync(() => api.get<Agency[]>('/admin/agencies'), []);
  const [edit, setEdit] = useState<Agency | null>(null);
  const [create, setCreate] = useState(false);
  const [creds, setCreds] = useState<{ email: string; pw: string } | null>(null);
  const st = { active: ['badge-ok', tr('فعّالة', 'Active')], pending: ['badge-warn', tr('قيد المراجعة', 'Pending')], suspended: ['badge-danger', tr('موقوفة', 'Suspended')] } as const;

  return (
    <>
      <PageTitle title={tr('الوكالات', 'Agencies')} action={<button className="btn btn-primary" onClick={() => setCreate(true)}>{tr('إضافة وكالة', 'Add agency')}</button>} />
      <section className="panel"><div className="tbl-wrap"><table className="tbl">
        <thead><tr><th>{tr('الوكالة', 'Agency')}</th><th>{tr('الحالة', 'Status')}</th><th>{tr('الخصم', 'Discount')}</th><th>{tr('الرصيد', 'Wallet')}</th><th>{tr('الحجوزات', 'Bookings')}</th><th>{tr('منذ', 'Since')}</th></tr></thead>
        <tbody>{(data ?? []).map((a) => (
          <tr key={a.id} data-click onClick={() => setEdit(a)}>
            <td><b>{a.name}</b><div className="muted small">{a.city} · {a.licenseNo}</div></td>
            <td><span className={`badge ${st[a.status][0]}`}>{st[a.status][1]}</span></td>
            <td className="num">{a.discountPct}%</td><td className="num">{money(a.walletBalance)}</td><td className="num">{a.bookings}</td><td className="small">{date(a.createdAt.slice(0, 10))}</td>
          </tr>))}
        </tbody>
      </table></div></section>

      <Topups onChange={reload} />
      {edit && <AgencyEditor key={edit.id} agency={edit} onClose={() => { setEdit(null); reload(); }} />}
      {create && <CreateAgency onClose={() => setCreate(false)} onDone={(email, pw) => { setCreate(false); setCreds({ email, pw }); reload(); }} err={err} toast={toast} />}
      {creds && (
        <Modal title={tr('تم إنشاء الوكالة', 'Agency created')} onClose={() => setCreds(null)}>
          <p className="muted">{tr('سلّم هذه البيانات لمسؤول الوكالة. لن تظهر كلمة المرور مرة أخرى.', 'Give these to the agency owner. The password is not shown again.')}</p>
          <div className="alert alert-info ltr" style={{ marginTop: '1rem', display: 'block' }}>{creds.email}<br /><b>{creds.pw}</b></div>
        </Modal>
      )}
    </>
  );
}

interface Topup { id: string; agencyName?: string; amount: number; method: string; reference: string; createdAt: string }

function Topups({ onChange }: { onChange: () => void }) {
  const { tr, money, date, err } = useI18n();
  const { toast } = useToast();
  const { data, reload } = useAsync(() => api.get<Topup[]>('/admin/topups?status=pending'), []);
  if (!data?.length) return null;
  const act = async (id: string, action: 'approve' | 'reject') => {
    if (action === 'approve' && !window.confirm(tr('هل وصل المبلغ فعلاً؟ سيُضاف إلى المحفظة فوراً.', 'Did the money really arrive? It will be added to the wallet immediately.'))) return;
    try { await api.post(`/admin/topups/${id}/${action}`); toast(action === 'approve' ? tr('تمت الموافقة وأُضيف الرصيد', 'Approved and credited') : tr('تم الرفض', 'Rejected')); reload(); onChange(); } catch (x) { toast(err(x), true); }
  };
  return (
    <section className="panel" style={{ marginTop: '1rem' }}>
      <div className="panel-pad"><h3>{tr('طلبات شحن المحفظة', 'Wallet top-up requests')}</h3></div>
      <div className="tbl-wrap"><table className="tbl"><tbody>{data.map((t) => (
        <tr key={t.id}><td><b>{t.agencyName}</b></td><td className="num"><b>{money(t.amount)}</b></td><td>{t.method}</td><td className="ltr small">{t.reference}</td><td className="small">{date(t.createdAt.slice(0, 10))}</td>
          <td style={{ textAlign: 'end' }}><button className="btn btn-primary btn-sm" onClick={() => act(t.id, 'approve')}>{tr('تأكيد وإضافة', 'Confirm & credit')}</button>{' '}<button className="btn btn-outline btn-sm" onClick={() => act(t.id, 'reject')}>{tr('رفض', 'Reject')}</button></td></tr>
      ))}</tbody></table></div>
    </section>
  );
}

function AgencyEditor({ agency, onClose }: { agency: Agency; onClose: () => void }) {
  const { tr, money, err } = useI18n();
  const { toast } = useToast();
  const [a, setA] = useState(agency);
  const [disc, setDisc] = useState(String(agency.discountPct));
  const [amt, setAmt] = useState('');
  const [note, setNote] = useState('');
  const { data: txs, reload } = useAsync(() => api.get<WalletTx[]>(`/admin/agencies/${agency.id}/transactions`), [agency.id]);
  const wrap = async (fn: () => Promise<Agency>, ok: string) => { try { setA(await fn()); toast(ok); reload(); } catch (x) { toast(err(x), true); } };
  return (
    <Modal title={a.name} onClose={onClose}>
      <div className="stack">
        <div className="row between wrap"><span className="muted">{a.city} · {a.phone}</span><b className="num">{money(a.walletBalance)}</b></div>
        <div className="row wrap">
          {(['active', 'pending', 'suspended'] as const).map((s) => (
            <button key={s} className={`btn btn-sm ${a.status === s ? 'btn-primary' : 'btn-outline'}`} onClick={() => wrap(() => api.patch<Agency>(`/admin/agencies/${a.id}`, { status: s }), tr('تم تحديث الحالة', 'Status updated'))}>
              {s === 'active' ? tr('فعّالة', 'Active') : s === 'pending' ? tr('قيد المراجعة', 'Pending') : tr('موقوفة', 'Suspended')}</button>
          ))}
        </div>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div className="field grow"><label htmlFor="dsc">{tr('نسبة خصم الوكالة (%)', 'Agency discount (%)')}</label><input id="dsc" type="number" min={0} max={50} step={0.5} value={disc} onChange={(e) => setDisc(e.target.value)} /></div>
          <button className="btn btn-primary" onClick={() => wrap(() => api.patch<Agency>(`/admin/agencies/${a.id}`, { discountPct: Number(disc) }), tr('تم حفظ الخصم', 'Discount saved'))}>{tr('حفظ', 'Save')}</button>
        </div>
        <form className="row" style={{ alignItems: 'flex-end' }} onSubmit={(e: FormEvent) => { e.preventDefault(); void wrap(() => api.post<Agency>(`/admin/agencies/${a.id}/wallet`, { amount: Number(amt), note }), tr('تم تعديل الرصيد', 'Balance adjusted')).then(() => { setAmt(''); setNote(''); }); }}>
          <div className="field" style={{ width: 120 }}><label htmlFor="am">{tr('المبلغ (±)', 'Amount (±)')}</label><input id="am" type="number" value={amt} onChange={(e) => setAmt(e.target.value)} required /></div>
          <div className="field grow"><label htmlFor="nt">{tr('ملاحظة', 'Note')}</label><input id="nt" value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <button className="btn btn-outline">{tr('تعديل الرصيد', 'Adjust')}</button>
        </form>
        <h4>{tr('سجل المحفظة', 'Wallet ledger')}</h4>
        <TxTable rows={(txs ?? []).slice(0, 8)} />
      </div>
    </Modal>
  );
}

function CreateAgency({ onClose, onDone, err, toast }: { onClose: () => void; onDone: (email: string, pw: string) => void; err: (e: unknown) => string; toast: (m: string, e?: boolean) => void }) {
  const { tr } = useI18n();
  const [f, setF] = useState({ name: '', licenseNo: '', city: '', phone: '', ownerName: '', ownerEmail: '', discountPct: '5' });
  const [busy, setBusy] = useState(false);
  const s = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }), required: true });
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true);
    try { const r = await api.post<{ tempPassword: string }>('/admin/agencies', { ...f, discountPct: Number(f.discountPct) }); onDone(f.ownerEmail, r.tempPassword); } catch (x) { toast(err(x), true); }
    setBusy(false);
  };
  return (
    <Modal title={tr('وكالة جديدة', 'New agency')} onClose={onClose}>
      <form className="form-grid" onSubmit={submit}>
        <div className="field full"><label htmlFor="a1">{tr('اسم الوكالة', 'Agency name')}</label><input id="a1" {...s('name')} /></div>
        <div className="field"><label htmlFor="a2">{tr('رقم الإجازة', 'License')}</label><input id="a2" dir="ltr" {...s('licenseNo')} /></div>
        <div className="field"><label htmlFor="a3">{tr('المدينة', 'City')}</label><input id="a3" {...s('city')} /></div>
        <div className="field"><label htmlFor="a4">{tr('الهاتف', 'Phone')}</label><input id="a4" dir="ltr" {...s('phone')} /></div>
        <div className="field"><label htmlFor="a5">{tr('الخصم %', 'Discount %')}</label><input id="a5" type="number" min={0} max={50} step={0.5} {...s('discountPct')} /></div>
        <div className="field"><label htmlFor="a6">{tr('اسم المسؤول', 'Owner name')}</label><input id="a6" {...s('ownerName')} /></div>
        <div className="field"><label htmlFor="a7">{tr('بريد المسؤول', 'Owner email')}</label><input id="a7" type="email" dir="ltr" {...s('ownerEmail')} /></div>
        <div className="full row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn btn-outline" onClick={onClose}>{tr('إلغاء', 'Cancel')}</button><button className="btn btn-primary" disabled={busy}>{tr('إنشاء', 'Create')}</button></div>
      </form>
    </Modal>
  );
}

interface AdminBookingRow {
  ref: string; status: 'confirmed' | 'ticketed' | 'cancelled'; createdAt: string;
  outbound: { from: string; to: string; departDate: string; airline: string | null; flightNumbers: string[]; departAt: string | null };
  inbound: { from: string; to: string; departDate: string; flightNumbers: string[] } | null;
  passengers: Array<{ type: string; title: string; firstName: string; lastName: string; dob: string; passport: string; passportExpiry?: string; nationality: string }>;
  pax: { adults: number; children: number; infants: number };
  contact: { name: string; email: string; phone: string };
  basePrice: number; markupPercent: number; finalPrice: number; payment: string; walletCharged: number;
  adminEmailSentAt: string | null; lastEmailError: string | null; adminNotes: string;
  offer: { deepLink?: string };
}

export function AdminBookings() {
  const { tr, money, date, err } = useI18n();
  const { toast } = useToast();
  const { data, reload } = useAsync(() => api.get<{ bookings: AdminBookingRow[] }>('/fly4all/bookings'), []);
  const rows = data?.bookings ?? [];
  const [open, setOpen] = useState<AdminBookingRow | null>(null);
  const [notes, setNotes] = useState('');
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast(ok); reload(); } catch (e) { toast(err(e), true); } };
  const setStatus = (ref: string, status: AdminBookingRow['status']) => {
    if (status === 'cancelled' && !window.confirm(tr('إلغاء هذا الحجز؟ إذا دُفع من محفظة وكالة فسيُرد المبلغ.', 'Cancel this booking? A wallet payment will be refunded.'))) return;
    return run(() => api.patch(`/fly4all/bookings/${encodeURIComponent(ref)}/status`, { status }), tr('تم تحديث الحالة', 'Status updated'));
  };
  const badge = (s: string) => s === 'ticketed' ? 'badge-ok' : s === 'cancelled' ? 'badge-danger' : 'badge-warn';
  const label = (s: string) => s === 'ticketed' ? tr('صدرت التذكرة', 'Ticketed') : s === 'cancelled' ? tr('ملغى', 'Cancelled') : tr('بانتظار الإصدار', 'To ticket');
  return (
    <>
      <PageTitle title={tr('حجوزات الطيران', 'Flight bookings')} />
      <section className="panel">
        {!rows.length ? <div className="empty"><h3>{tr('لا توجد حجوزات بعد', 'No bookings yet')}</h3></div> : (
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr>
              <th>{tr('المرجع', 'Reference')}</th><th>{tr('الرحلة', 'Flight')}</th><th>{tr('العميل', 'Customer')}</th>
              <th>{tr('سعر Fly4all', 'Fly4all fare')}</th><th>{tr('الزيادة', 'Raise')}</th><th>{tr('المحصَّل', 'Charged')}</th>
              <th>{tr('إشعار البريد', 'Email')}</th><th>{tr('الحالة', 'Status')}</th><th>{tr('إجراء', 'Action')}</th>
            </tr></thead>
            <tbody>{rows.map((b) => (
              <tr key={b.ref}>
                <td className="ltr"><button className="link-more" onClick={() => { setOpen(b); setNotes(b.adminNotes); }}><b>{b.ref}</b></button><div className="muted small">{date(b.createdAt.slice(0, 10))}</div></td>
                <td><b>{b.outbound.from} {b.inbound ? '⇄' : '→'} {b.outbound.to}</b><div className="muted small">{b.outbound.airline} {b.outbound.flightNumbers.join(', ')} · {b.outbound.departDate}{b.inbound ? ` / ${b.inbound.departDate}` : ''}</div></td>
                <td><div>{b.contact.name}</div><div className="muted small ltr">{b.contact.phone}</div><div className="muted small">{b.pax.adults}+{b.pax.children}+{b.pax.infants}</div></td>
                <td className="num">{money(b.basePrice)}</td><td className="num">{b.markupPercent}%</td>
                <td className="num"><b>{money(b.finalPrice)}</b><div className="muted small">{b.walletCharged > 0 ? tr('من المحفظة', 'wallet') : b.payment}</div></td>
                <td className="small">{b.adminEmailSentAt ? tr('أُرسل', 'Sent') : <button className="btn btn-outline btn-sm" onClick={() => run(() => api.post(`/fly4all/bookings/${b.ref}/resend-email`), tr('تمت المحاولة', 'Resend attempted'))}>{tr('إعادة إرسال', 'Resend')}</button>}{b.lastEmailError && !b.adminEmailSentAt && <div className="small muted">{b.lastEmailError.slice(0, 60)}</div>}</td>
                <td><span className={`badge ${badge(b.status)}`}>{label(b.status)}</span></td>
                <td><div className="row" style={{ gap: '.35rem', flexWrap: 'wrap' }}>
                  {b.status === 'confirmed' && <button className="btn btn-primary btn-sm" onClick={() => setStatus(b.ref, 'ticketed')}>{tr('تم الإصدار', 'Mark ticketed')}</button>}
                  {b.status !== 'cancelled' && <button className="btn btn-outline btn-sm" onClick={() => setStatus(b.ref, 'cancelled')}>{tr('إلغاء', 'Cancel')}</button>}
                </div></td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
      <p className="muted small" style={{ marginTop: '.75rem' }}>{tr('احجز كل رحلة يدوياً على Fly4all بنفس الأسماء، ثم اضغط «تم الإصدار». السعر الأساسي ونسبة الزيادة لا تظهر للعملاء.', 'Book each itinerary manually on Fly4all with the same names, then press “Mark ticketed”. The fare and raise are never shown to customers.')}</p>
      {open && (
        <Modal title={open.ref} onClose={() => setOpen(null)}>
          <div className="stack">
            <div><b>{open.outbound.from} → {open.outbound.to}</b> · {open.outbound.departDate}{open.inbound && <> · <b>{open.inbound.from} → {open.inbound.to}</b> {open.inbound.departDate}</>}</div>
            {open.offer.deepLink && <a className="link-more ltr" href={open.offer.deepLink} target="_blank" rel="noopener noreferrer">{tr('فتح Fly4all', 'Open Fly4all')}</a>}
            <div className="tbl-wrap"><table className="tbl"><thead><tr><th>{tr('الاسم', 'Name')}</th><th>{tr('الميلاد', 'DOB')}</th><th>{tr('الجواز', 'Passport')}</th><th>{tr('الانتهاء', 'Expiry')}</th><th>{tr('الجنسية', 'Nationality')}</th></tr></thead>
              <tbody>{open.passengers.map((p, i) => <tr key={i}><td>{p.title} {p.firstName} {p.lastName} <span className="muted small">({p.type})</span></td><td className="ltr">{p.dob}</td><td className="ltr">{p.passport}</td><td className="ltr">{p.passportExpiry}</td><td>{p.nationality}</td></tr>)}</tbody></table></div>
            <div className="small">{open.contact.name} · <span className="ltr">{open.contact.phone}</span> · <span className="ltr">{open.contact.email}</span></div>
            <div className="field"><label htmlFor="nts">{tr('ملاحظات داخلية', 'Internal notes')}</label><textarea id="nts" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
            <button className="btn btn-primary" onClick={() => run(() => api.patch(`/fly4all/bookings/${open.ref}/notes`, { notes }), tr('تم الحفظ', 'Saved'))}>{tr('حفظ الملاحظات', 'Save notes')}</button>
          </div>
        </Modal>
      )}
    </>
  );
}

export function AdminUsers() {
  const { tr, date } = useI18n();
  const { data } = useAsync(() => api.get<(User & { agencyName?: string })[]>('/admin/users'), []);
  const role = { admin: tr('مدير', 'Admin'), agency: tr('وكالة', 'Agency'), visitor: tr('زائر', 'Visitor') };
  return (
    <><PageTitle title={tr('المستخدمون', 'Users')} />
      <section className="panel"><div className="tbl-wrap"><table className="tbl">
        <thead><tr><th>{tr('الاسم', 'Name')}</th><th>{tr('البريد', 'Email')}</th><th>{tr('الدور', 'Role')}</th><th>{tr('الوكالة', 'Agency')}</th><th>{tr('التسجيل', 'Joined')}</th></tr></thead>
        <tbody>{(data ?? []).map((u) => (<tr key={u.id}><td><b>{u.name}</b></td><td className="ltr">{u.email}</td><td><span className="badge badge-teal">{role[u.role]}</span></td><td className="small">{u.agencyName ?? '—'}</td><td className="small">{date(u.createdAt.slice(0, 10))}</td></tr>))}</tbody>
      </table></div></section></>
  );
}

export function AdminRequests() {
  const { tr, date } = useI18n();
  const { data } = useAsync(() => api.get<{ id: string; service: string; name: string; phone: string; details: string; createdAt: string }[]>('/admin/requests'), []);
  return (
    <><PageTitle title={tr('طلبات الخدمات والتواصل', 'Service and contact requests')} />
      <section className="panel">{!data?.length ? <div className="empty"><h3>{tr('لا توجد طلبات', 'No requests yet')}</h3></div> : <div className="tbl-wrap"><table className="tbl">
        <thead><tr><th>{tr('الخدمة', 'Service')}</th><th>{tr('الاسم', 'Name')}</th><th>{tr('الهاتف', 'Phone')}</th><th>{tr('التفاصيل', 'Details')}</th><th>{tr('التاريخ', 'Date')}</th></tr></thead>
        <tbody>{data.map((r) => (<tr key={r.id}><td><span className="badge">{r.service}</span></td><td>{r.name}</td><td className="ltr">{r.phone}</td><td className="small">{r.details}</td><td className="small">{date(r.createdAt.slice(0, 10))}</td></tr>))}</tbody>
      </table></div>}</section></>
  );
}
