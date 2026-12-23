import { useEffect, useState, type FormEvent } from 'react';
import { Check } from 'lucide-react';
import { api, useAsync } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { Modal, useToast } from '../components/ui';
import { BookingsTable, PageTitle, Stat, TxTable } from './shared';
import type { Agency, Booking, User, WalletTx } from '../lib/types';

interface Overview {
  totals: { bookings: number; revenue: number; activeAgencies: number; pendingAgencies: number; openRequests: number };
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
  const [s, setS] = useState({ flightsAdjustPct: 0, hotelsAdjustPct: 0 });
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
      <div className="dash-cols">{row(tr('أسعار الطيران', 'Flight prices'), 'flightsAdjustPct')}{row(tr('أسعار الفنادق', 'Hotel prices'), 'hotelsAdjustPct')}</div>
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
    </>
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

type Fly4allBooking = {
  reference: string; status: 'confirmed' | 'ticketed' | 'cancelled'; offer_id: string;
  base_price: number; markup_percent: number; final_price: number; currency: string;
  contact_name: string; contact_email: string; contact_phone: string;
  passengers: Array<{ firstName: string; lastName: string }>; offer_snapshot: any;
  admin_email_sent_at: string | null; created_at: string;
};

export function AdminBookings() {
  const { tr, money, date, err } = useI18n();
  const { toast } = useToast();
  const { data, reload } = useAsync(() => api.get<{ bookings: Fly4allBooking[] }>('/fly4all/bookings').then((r: any) => r?.bookings ?? r), []);
  const rows = (data as Fly4allBooking[] | null) ?? [];
  const setStatus = async (ref: string, status: Fly4allBooking['status']) => {
    try {
      await api.patch(`/fly4all/bookings/${encodeURIComponent(ref)}/status`, { status });
      toast(tr('تم تحديث الحالة', 'Status updated'));
      reload();
    } catch (e) { toast(err(e), true); }
  };
  const badge = (s: string) => s === 'ticketed' ? 'badge-ok' : s === 'cancelled' ? 'badge-danger' : 'badge-warn';
  return (
    <>
      <PageTitle title={tr('حجوزات الطيران (Fly4all)', 'Flight bookings (Fly4all)')} />
      <section className="panel">
        {!rows.length ? <div className="empty"><h3>{tr('لا توجد حجوزات بعد', 'No bookings yet')}</h3></div> : (
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr>
              <th>{tr('المرجع', 'Reference')}</th><th>{tr('الرحلة', 'Flight')}</th><th>{tr('العميل', 'Customer')}</th>
              <th>{tr('السعر الأساسي', 'Base')}</th><th>{tr('الزيادة %', 'Markup %')}</th><th>{tr('النهائي', 'Final')}</th>
              <th>{tr('إشعار الأدمن', 'Admin email')}</th><th>{tr('الحالة', 'Status')}</th><th>{tr('إجراء', 'Action')}</th>
            </tr></thead>
            <tbody>{rows.map((b) => {
              const o = b.offer_snapshot || {};
              const pax = Array.isArray(b.passengers) ? b.passengers : [];
              return (
                <tr key={b.reference}>
                  <td className="ltr"><b>{b.reference}</b><div className="muted small">{date(String(b.created_at).slice(0, 10))}</div></td>
                  <td><b>{o.from} → {o.to}</b><div className="muted small">{o.airline || ''} {(o.flightNumbers||[]).join(', ')} · {(o.departAt||'').slice(0,16).replace('T',' ')}</div></td>
                  <td><div>{b.contact_name}</div><div className="muted small ltr">{b.contact_phone}</div><div className="muted small ltr">{b.contact_email}</div><div className="muted small">{pax.map((p)=>`${p.firstName||''} ${p.lastName||''}`.trim()).filter(Boolean).join(', ')}</div></td>
                  <td className="num">{money(Number(b.base_price))}</td>
                  <td className="num">{Number(b.markup_percent)}%</td>
                  <td className="num"><b>{money(Number(b.final_price))}</b></td>
                  <td className="small">{b.admin_email_sent_at ? tr('تم الإرسال', 'Sent') : tr('لم يُرسل', 'Not sent')}</td>
                  <td><span className={`badge ${badge(b.status)}`}>{b.status}</span></td>
                  <td>
                    <div className="row" style={{ gap: '.35rem', flexWrap: 'wrap' }}>
                      {b.status !== 'ticketed' && <button className="btn btn-primary btn-sm" onClick={() => setStatus(b.reference, 'ticketed')}>{tr('تم الإصدار', 'Ticketed')}</button>}
                      {b.status !== 'cancelled' && <button className="btn btn-outline btn-sm" onClick={() => setStatus(b.reference, 'cancelled')}>{tr('إلغاء', 'Cancel')}</button>}
                    </div>
                  </td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </section>
      <p className="muted small" style={{ marginTop: '.75rem' }}>{tr('هذه الحجوزات تُحجز يدوياً على Fly4all. البريد للإدارة يحتوي السعر الأساسي ونسبة الزيادة والسعر النهائي.', 'These are booked manually on Fly4all. Admin email includes base price, markup %, and final price.')}</p>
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
