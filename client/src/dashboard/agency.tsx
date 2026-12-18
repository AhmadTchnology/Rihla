import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, qs, useAsync } from '../lib/api';
import { useI18n, addDays, todayStr, time } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { useAirports } from '../lib/meta';
import { Modal, useToast } from '../components/ui';
import { SearchBox } from '../components/SearchBox';
import { BookingsTable, PageTitle, Stat, TxTable } from './shared';
import type { Agency, Booking, FlightOffer, FlightSearch, User, WalletTx } from '../lib/types';

function PendingNotice() {
  const { tr } = useI18n();
  const { agency } = useAuth();
  if (!agency || agency.status === 'active') return null;
  return <div className="alert alert-warn" style={{ marginBottom: '1rem' }}>{agency.status === 'pending'
    ? tr('طلب وكالتك قيد المراجعة. يمكنك التصفح بالأسعار العامة، وتُفعَّل المحفظة وأسعار الوكالة بعد الموافقة.', 'Your agency request is under review. You can browse at public prices; the wallet and agency rates unlock after approval.')
    : tr('حساب الوكالة موقوف. تواصل مع الإدارة.', 'This agency account is suspended. Contact the admin team.')}</div>;
}

interface Overview { agency: Agency; stats: { bookingsThisMonth: number; spendThisMonth: number; savedThisMonth: number; teamSize: number }; recent: Booking[]; transactions: WalletTx[] }

export function AgencyOverview() {
  const { tr, money } = useI18n();
  const { data } = useAsync(() => api.get<Overview>('/agency/overview'), []);
  if (!data) return <div className="skel" style={{ height: 300 }} />;
  const s = data.stats;
  return (
    <>
      <PageTitle title={data.agency.name} action={<Link to="/agency/wallet" className="btn btn-outline">{tr('المحفظة', 'Wallet')}</Link>} />
      <PendingNotice />
      <div className="stats">
        <Stat label={tr('رصيد المحفظة', 'Wallet balance')} value={money(data.agency.walletBalance)} />
        <Stat label={tr('حجوزات هذا الشهر', 'Bookings this month')} value={s.bookingsThisMonth} />
        <Stat label={tr('إنفاق هذا الشهر', 'Spend this month')} value={money(s.spendThisMonth)} />
        <Stat label={tr('وفّرتَ هذا الشهر', 'Saved this month')} value={money(s.savedThisMonth)} sub={`${tr('خصم', 'discount')} ${data.agency.discountPct}%`} tone="lime" />
      </div>
      <section className="panel panel-pad" style={{ marginBottom: '1rem' }}><h3 style={{ marginBottom: '.75rem' }}>{tr('بحث سريع بأسعار الوكالة', 'Quick search at agency rates')}</h3><SearchBox compact /></section>
      <section className="panel"><div className="panel-pad row between"><h3>{tr('آخر الحجوزات', 'Recent bookings')}</h3><Link className="link-more" to="/agency/bookings">{tr('الكل', 'All')}</Link></div><BookingsTable rows={data.recent} /></section>
    </>
  );
}

export function AgencyBook() {
  const { tr } = useI18n();
  return (
    <>
      <PageTitle title={tr('حجز جديد', 'New booking')} />
      <PendingNotice />
      <p className="muted" style={{ marginBottom: '1rem' }}>{tr('تظهر النتائج بأسعار الوكالة، ويمكن الدفع من المحفظة عند التأكيد.', 'Results show agency rates, and you can pay from the wallet at checkout.')}</p>
      <div className="panel panel-pad"><SearchBox compact /></div>
    </>
  );
}

export function AgencyGroups() {
  const { tr, pick, money, lang, err, date } = useI18n();
  const { toast } = useToast();
  const { agency, refresh } = useAuth();
  const airports = useAirports();
  const [f, setF] = useState({ from: 'BGW', to: 'IST', date: addDays(todayStr(), 30), ret: addDays(todayStr(), 37), list: '' });
  const [res, setRes] = useState<FlightSearch | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Booking | null>(null);

  const names = f.list.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const [name, passport] = l.split(',').map((x) => x.trim());
    const parts = name.split(/\s+/);
    return { type: 'adult' as const, firstName: parts[0] ?? '', lastName: parts.slice(1).join(' ') || '-', passport: passport || undefined };
  });
  const n = names.length;

  const search = async (e: FormEvent) => {
    e.preventDefault();
    if (n < 10) { toast(tr('المجموعة تبدأ من 10 أسماء.', 'Groups start at 10 names.'), true); return; }
    if (n > 60) { toast(tr('الحد الأقصى 60 اسماً في الحجز الواحد.', 'Maximum 60 names per booking.'), true); return; }
    setBusy(true);
    try { setRes(await api.get<FlightSearch>(`/flights/search?${qs({ from: f.from, to: f.to, date: f.date, ret: f.ret, adults: n, children: 0, infants: 0, cabin: 'economy' })}`)); } catch (x) { toast(err(x), true); }
    setBusy(false);
  };
  const book = async (o: FlightOffer) => {
    if (!res) return;
    setBusy(true);
    try {
      const b = await api.post<Booking>('/bookings', {
        kind: 'flight', query: res.query, offerId: o.id, passengers: names,
        contact: { email: 'group@agency.local', phone: agency?.phone ?? '000000' }, payment: 'wallet',
      });
      setDone(b); await refresh();
    } catch (x) { toast(err(x), true); }
    setBusy(false);
  };

  return (
    <>
      <PageTitle title={tr('حجز مجموعة', 'Group booking')} />
      <PendingNotice />
      <form className="panel panel-pad stack" onSubmit={search}>
        <div className="form-grid">
          {(['from', 'to'] as const).map((k) => (
            <div className="field" key={k}><label htmlFor={`g${k}`}>{k === 'from' ? tr('من', 'From') : tr('إلى', 'To')}</label>
              <select id={`g${k}`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}>{airports.map((a) => <option key={a.code} value={a.code}>{pick(a, 'city')} ({a.code})</option>)}</select></div>
          ))}
          <div className="field"><label htmlFor="gd">{tr('المغادرة', 'Depart')}</label><input id="gd" type="date" min={todayStr()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
          <div className="field"><label htmlFor="gr">{tr('العودة', 'Return')}</label><input id="gr" type="date" min={f.date} value={f.ret} onChange={(e) => setF({ ...f, ret: e.target.value })} /></div>
          <div className="field full"><label htmlFor="gl">{tr('قائمة المسافرين: اسم في كل سطر، ورقم الجواز بعد فاصلة', 'Passenger list: one name per line, passport after a comma')} ({n})</label>
            <textarea id="gl" dir="ltr" rows={8} placeholder={'Ali Hassan, A1234567\nSara Kareem, B7654321'} value={f.list} onChange={(e) => setF({ ...f, list: e.target.value })} /></div>
        </div>
        <button className="btn btn-primary" disabled={busy || f.from === f.to}>{tr('عرض الأسعار', 'Get fares')}</button>
      </form>
      {res && (
        <section className="panel" style={{ marginTop: '1rem' }}>
          <div className="panel-pad"><h3>{tr('اختر الرحلة', 'Choose a flight')} · {n} {tr('مسافراً', 'travelers')}</h3></div>
          <div className="tbl-wrap"><table className="tbl"><tbody>
            {res.offers.slice(0, 6).map((o) => (
              <tr key={o.id}>
                <td><b>{pick(o.airline, 'name')}</b><div className="muted small ltr">{o.outbound.flightNo} · {time(o.outbound.departAt)}</div></td>
                <td className="small">{o.outbound.stops ? tr('توقف واحد', '1 stop') : tr('مباشرة', 'Direct')}</td>
                <td className="num"><b>{money(o.price)}</b><div className="muted small">{money(o.perAdult)} / {tr('للفرد', 'person')}</div></td>
                <td style={{ textAlign: 'end' }}><button className="btn btn-primary btn-sm" disabled={busy || agency?.status !== 'active'} onClick={() => book(o)}>{tr('احجز من المحفظة', 'Book from wallet')}</button></td>
              </tr>))}
          </tbody></table></div>
        </section>
      )}
      {done && (
        <Modal title={tr('تم حجز المجموعة', 'Group booked')} onClose={() => setDone(null)}>
          <p>{tr('رقم الحجز', 'Reference')}: <b className="ltr">{done.ref}</b></p>
          <p className="muted">{done.passengers.length} {tr('مسافراً', 'travelers')} · {date(done.summary.date)} · {money(done.total)} {lang === 'ar' ? '' : ''}</p>
        </Modal>
      )}
    </>
  );
}

export function AgencyWallet() {
  const { tr, money, err } = useI18n();
  const { toast } = useToast();
  const { refresh } = useAuth();
  const { data, reload } = useAsync(() => api.get<{ balance: number; status: string; transactions: WalletTx[] }>('/agency/wallet'), []);
  const [amount, setAmount] = useState('500');
  const [method, setMethod] = useState('zaincash');
  const top = async (e: FormEvent) => {
    e.preventDefault();
    try { await api.post('/agency/wallet/topup', { amount: Number(amount), method }); toast(tr('تم شحن المحفظة', 'Wallet topped up')); reload(); await refresh(); } catch (x) { toast(err(x), true); }
  };
  return (
    <>
      <PageTitle title={tr('المحفظة المشتركة', 'Shared wallet')} />
      <PendingNotice />
      <div className="dash-cols">
        <Stat label={tr('الرصيد الحالي', 'Current balance')} value={data ? money(data.balance) : '—'} sub={tr('يستخدمه كل موظفي الوكالة', 'Used by everyone on your team')} />
        <form className="panel panel-pad stack" onSubmit={top}>
          <h3>{tr('شحن المحفظة', 'Top up')}</h3>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <div className="field grow"><label htmlFor="ta">{tr('المبلغ (دولار)', 'Amount (USD)')}</label><input id="ta" type="number" min={50} max={50000} value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
            <div className="field grow"><label htmlFor="tm">{tr('الطريقة', 'Method')}</label>
              <select id="tm" value={method} onChange={(e) => setMethod(e.target.value)}><option value="zaincash">ZainCash</option><option value="qicard">Qi Card</option><option value="fastpay">FastPay</option><option value="bank">{tr('حوالة بنكية', 'Bank transfer')}</option></select></div>
            <button className="btn btn-primary" disabled={data?.status !== 'active'}>{tr('شحن', 'Top up')}</button>
          </div>
          <p className="muted small">{tr('نسخة تجريبية: يُضاف الرصيد فوراً دون دفع فعلي.', 'Demo build: credit is added instantly with no real payment.')}</p>
        </form>
      </div>
      <section className="panel" style={{ marginTop: '1rem' }}><div className="panel-pad"><h3>{tr('سجل الحركات', 'Ledger')}</h3></div><TxTable rows={data?.transactions ?? []} /></section>
    </>
  );
}

export function AgencyTeam() {
  const { tr, date, err } = useI18n();
  const { toast } = useToast();
  const { data, reload } = useAsync(() => api.get<User[]>('/agency/team'), []);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: '', email: '' });
  const [pw, setPw] = useState('');
  const add = async (e: FormEvent) => {
    e.preventDefault();
    try { const r = await api.post<{ tempPassword: string }>('/agency/team', f); setPw(r.tempPassword); reload(); } catch (x) { toast(err(x), true); }
  };
  return (
    <>
      <PageTitle title={tr('فريق الوكالة', 'Team')} action={<button className="btn btn-primary" onClick={() => { setOpen(true); setPw(''); setF({ name: '', email: '' }); }}>{tr('إضافة موظف', 'Add member')}</button>} />
      <section className="panel"><div className="tbl-wrap"><table className="tbl">
        <thead><tr><th>{tr('الاسم', 'Name')}</th><th>{tr('البريد', 'Email')}</th><th>{tr('أُضيف', 'Added')}</th></tr></thead>
        <tbody>{(data ?? []).map((u) => <tr key={u.id}><td><b>{u.name}</b></td><td className="ltr">{u.email}</td><td className="small">{date(u.createdAt.slice(0, 10))}</td></tr>)}</tbody>
      </table></div></section>
      {open && (
        <Modal title={tr('موظف جديد', 'New team member')} onClose={() => setOpen(false)}>
          {pw ? (<div className="stack"><p className="muted">{tr('سلّم كلمة المرور المؤقتة للموظف. لن تظهر مرة أخرى.', 'Give the temporary password to your colleague. It is not shown again.')}</p><div className="alert alert-info ltr" style={{ display: 'block' }}>{f.email}<br /><b>{pw}</b></div></div>) : (
            <form className="stack" onSubmit={add}>
              <div className="field"><label htmlFor="tn">{tr('الاسم', 'Name')}</label><input id="tn" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
              <div className="field"><label htmlFor="te">{tr('البريد الإلكتروني', 'Email')}</label><input id="te" type="email" dir="ltr" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
              <button className="btn btn-primary">{tr('إضافة', 'Add')}</button>
            </form>)}
        </Modal>
      )}
    </>
  );
}

export function AgencyBookings() {
  const { tr } = useI18n();
  const { data } = useAsync(() => api.get<Booking[]>('/bookings'), []);
  return (<><PageTitle title={tr('حجوزات الوكالة', 'Agency bookings')} /><section className="panel"><BookingsTable rows={data ?? []} /></section></>);
}
