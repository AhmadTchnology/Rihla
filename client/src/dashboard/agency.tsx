import { MapPin } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { FlightDetails } from '../components/FlightDetails';
import { Link } from 'react-router-dom';
import { api, ApiError, useAsync } from '../lib/api';
import { useI18n, addDays, todayStr, time, dur } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import { useAirports } from '../lib/meta';
import { Combo, airportOptions } from '../components/SearchBox';
import { Modal, useToast } from '../components/ui';
import { SearchBox } from '../components/SearchBox';
import { BookingsTable, PageTitle, Stat, TxTable } from './shared';
import { fetchFares, quoteTrip, bookTrip, type Quote } from '../lib/flights';
import type { Agency, Booking, BookingView, FareLeg, User, WalletTx } from '../lib/types';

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

interface TopupReq { id: string; amount: number; method: string; reference: string; status: string; createdAt: string }

export function AgencyGroups() {
  const { lang, tr, pick, money, err, date } = useI18n();
  const { toast } = useToast();
  const { user, agency, refresh } = useAuth();
  const airports = useAirports();
  const [f, setF] = useState({ from: 'BGW', to: 'IST', date: addDays(todayStr(), 30), ret: '', list: '' });
  const [out, setOut] = useState<FareLeg[] | null>(null);
  const [back, setBack] = useState<FareLeg[] | null>(null);
  const [pickedOut, setPickedOut] = useState<FareLeg | null>(null);
  const [pickedBack, setPickedBack] = useState<FareLeg | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<BookingView | null>(null);
  const newKey = () => (crypto.randomUUID?.() ?? String(Date.now()) + Math.random().toString(36).slice(2)).replace(/-/g, '');
  const [idem, setIdem] = useState(newKey);
  const [searched, setSearched] = useState(0); // fares are only valid for the number of names they were searched with

  // One traveler per line:  First Last, passport, date of birth, passport expiry, M or F, nationality code (default IQ)
  const parsed = f.list.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const [name = '', passport = '', dob = '', passportExpiry = '', gender = '', nationality = '', nationalId = ''] = l.split(',').map((x) => x.trim());
    const parts = name.split(/\s+/);
    const g = gender.toUpperCase();
    return { type: 'adult' as const, title: g === 'F' ? 'MS' : g === 'M' ? 'MR' : '', firstName: parts[0] ?? '', lastName: parts.slice(1).join(' '), passport: passport.toUpperCase(), dob, passportExpiry, nationality: nationality || 'IQ', nationalId: nationalId || undefined };
  });
  const n = parsed.length;
  const lineErr = parsed.findIndex((p) => !p.title || !p.firstName || !p.lastName || !/^[A-Z0-9]{6,12}$/.test(p.passport) || !/^\d{4}-\d{2}-\d{2}$/.test(p.dob) || !/^\d{4}-\d{2}-\d{2}$/.test(p.passportExpiry));

  const city = (c: string) => { const a = airports.find((x) => x.code === c); return a ? pick(a, 'city') : c; };

  const search = async (e: FormEvent) => {
    e.preventDefault();
    if (n < 10) { toast(tr('المجموعة تبدأ من 10 أسماء.', 'Groups start at 10 names.'), true); return; }
    if (n > 60) { toast(tr('الحد الأقصى 60 اسماً في الحجز الواحد.', 'Maximum 60 names per booking.'), true); return; }
    if (lineErr >= 0) { toast(tr(`السطر ${lineErr + 1}: الاسم، الجواز، تاريخ الميلاد، انتهاء الجواز (YYYY-MM-DD)، M أو F.`, `Line ${lineErr + 1}: name, passport, date of birth, passport expiry (YYYY-MM-DD), M or F.`), true); return; }
    setBusy(true); setOut(null); setBack(null); setPickedOut(null); setPickedBack(null); setQuote(null);
    try {
      const [o, r] = await Promise.all([
        fetchFares({ from: f.from, to: f.to, date: f.date, adults: n, children: 0, infants: 0 }),
        f.ret ? fetchFares({ from: f.to, to: f.from, date: f.ret, adults: n, children: 0, infants: 0 }) : Promise.resolve(null),
      ]);
      setOut(o.offers); setBack(r ? r.offers : null); setSearched(n);
    } catch (x) { toast(err(x), true); }
    setBusy(false);
  };

  const ready = !!pickedOut && (!f.ret || !!pickedBack);
  const price = async (o: FareLeg | null, r: FareLeg | null) => {
    if (!o || (f.ret && !r)) return;
    try { setQuote(await quoteTrip({ offerId: o.id, returnOfferId: r?.id, adults: n, children: 0, infants: 0 })); } catch (x) { toast(err(x), true); }
  };

  const book = async () => {
    if (!pickedOut || !quote || !user) return;
    if (n !== searched || lineErr >= 0) { toast(tr('تغيّرت قائمة المسافرين. ابحث من جديد.', 'The traveler list changed. Get fares again.'), true); return; }
    setBusy(true);
    try {
      const b = await bookTrip({
        offerId: pickedOut.id, returnOfferId: pickedBack?.id, expectedTotal: quote.total, idempotencyKey: idem,
        passengers: parsed, contact: { name: user.name, email: user.email, phone: agency?.phone ?? user.phone ?? '' }, payment: 'wallet',
      });
      setDone(b); setIdem(newKey()); setOut(null); setBack(null); setPickedOut(null); setPickedBack(null); setQuote(null); await refresh();
    } catch (x) {
      toast(err(x), true);
      if (x instanceof ApiError && x.code === 'PRICE_CHANGED') { setIdem(newKey()); setQuote(null); await price(pickedOut, pickedBack); }
    }
    setBusy(false);
  };

  const table = (rows: FareLeg[], picked: FareLeg | null, onPick: (o: FareLeg) => void) => (
    <div className="tbl-wrap"><table className="tbl"><tbody>
      {rows.slice(0, 8).map((o) => (
        <tr key={o.id} data-on={picked?.id === o.id}>
          <td><b>{o.airline}</b><div className="muted small ltr">{o.flightNos.join(' · ')} · {time(o.departAt)} {dur(o.durationMin, 'en') && `· ${dur(o.durationMin, 'en')}`}</div><FlightDetails segments={o.segments} seatsLeft={o.seatsLeft} /></td>
          <td className="small">{o.stops ? `${o.stops} ${tr('توقف', 'stop')}${o.via.length ? ` (${o.via.join(', ')})` : ''}` : tr('مباشرة', 'Direct')}</td>
          <td className="num"><b>{money(o.price)}</b><div className="muted small">{tr('المجموع', 'group total')}</div></td>
          <td style={{ textAlign: 'end' }}><button className={`btn btn-sm ${picked?.id === o.id ? 'btn-outline' : 'btn-primary'}`} onClick={() => onPick(o)}>{picked?.id === o.id ? tr('تم الاختيار', 'Selected') : tr('اختيار', 'Select')}</button></td>
        </tr>))}
      {!rows.length && <tr><td className="muted">{tr('لا توجد رحلات في هذا التاريخ.', 'No flights on this date.')}</td></tr>}
    </tbody></table></div>
  );

  return (
    <>
      <PageTitle title={tr('حجز مجموعة', 'Group booking')} />
      <PendingNotice />
      <form className="panel panel-pad stack" onSubmit={search}>
        <div className="form-grid">
          {(['from', 'to'] as const).map((k) => (
            <Combo key={k} label={k === 'from' ? tr('من', 'From') : tr('إلى', 'To')} value={f[k]} onChange={(v) => setF({ ...f, [k]: v })}
              options={airportOptions(airports, lang)} placeholder={tr('مدينة أو مطار', 'City or airport')} icon={<MapPin size={18} />} />
          ))}
          <div className="field"><label htmlFor="gd">{tr('المغادرة', 'Depart')}</label><input id="gd" type="date" min={todayStr()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
          <div className="field"><label htmlFor="gr">{tr('العودة (اختياري)', 'Return (optional)')}</label><input id="gr" type="date" min={f.date} value={f.ret} onChange={(e) => setF({ ...f, ret: e.target.value })} /></div>
          <div className="field full"><label htmlFor="gl">{tr('المسافرون: سطر لكل مسافر: الاسم، رقم الجواز، تاريخ الميلاد، انتهاء الجواز، M أو F، رمز الجنسية (اختياري)، الرقم الوطني (للإيرانيين)', 'Travelers: one per line: name, passport number, date of birth, passport expiry, M or F, nationality code (optional)')}</label>
            <textarea id="gl" dir="ltr" rows={8} placeholder={'Ali Hassan, A1234567, 1990-05-01, 2032-01-01, M\nSara Kareem, B7654321, 1992-03-12, 2033-06-30, F, LB'} value={f.list} onChange={(e) => setF({ ...f, list: e.target.value })} />
            <small className="muted">{n} {tr('مسافراً', 'travelers')} · {tr('التواريخ بصيغة YYYY-MM-DD، والأسماء بحروف لاتينية', 'dates as YYYY-MM-DD, names in Latin letters')}</small></div>
        </div>
        <button className="btn btn-primary" disabled={busy || f.from === f.to}>{busy && !out ? tr('جارٍ البحث…', 'Searching…') : tr('عرض الأسعار', 'Get fares')}</button>
      </form>
      {out && (
        <section className="panel" style={{ marginTop: '1rem' }}>
          <div className="panel-pad"><h3>{city(f.from)} → {city(f.to)} · {date(f.date, 'day')} · {n} {tr('مسافراً', 'travelers')}</h3></div>
          {table(out, pickedOut, (o) => { setPickedOut(o); setQuote(null); void price(o, pickedBack); })}
        </section>
      )}
      {back && (
        <section className="panel" style={{ marginTop: '1rem' }}>
          <div className="panel-pad"><h3>{city(f.to)} → {city(f.from)} · {date(f.ret, 'day')}</h3></div>
          {table(back, pickedBack, (o) => { setPickedBack(o); setQuote(null); void price(pickedOut, o); })}
        </section>
      )}
      {ready && (
        <section className="panel panel-pad row between wrap" style={{ marginTop: '1rem' }}>
          <div>{quote ? <><b className="num" style={{ fontSize: '1.3rem' }}>{money(quote.total)}</b> <span className="muted small">· {money(quote.perPerson)} {tr('للفرد', 'per person')} · {tr('خصم الوكالة مطبّق', 'agency rate applied')}</span></> : <span className="muted">{tr('جارٍ حساب السعر…', 'Calculating price…')}</span>}</div>
          <button className="btn btn-primary" disabled={busy || !quote || agency?.status !== 'active'} onClick={book}>{tr('احجز من المحفظة', 'Book from wallet')}</button>
        </section>
      )}
      {done && (
        <Modal title={tr('تم حجز المجموعة', 'Group booked')} onClose={() => setDone(null)}>
          <p>{tr('رقم الحجز', 'Reference')}: <b className="ltr">{done.ref}</b></p>
          <p className="muted">{done.passengers.length} {tr('مسافراً', 'travelers')} · {date(done.outbound.departDate)} · {money(done.total)}</p>
          <p className="muted small">{tr('خُصم المبلغ من المحفظة وأُبلغ فريقنا لإصدار التذاكر.', 'The amount was deducted from your wallet and our team was notified to issue the tickets.')}</p>
        </Modal>
      )}
    </>
  );
}

export function AgencyWallet() {
  const { tr, money, err, date } = useI18n();
  const { toast } = useToast();
  const { data, reload } = useAsync(() => api.get<{ balance: number; status: string; transactions: WalletTx[]; pendingTopups: TopupReq[] }>('/agency/wallet'), []);
  const [amount, setAmount] = useState('500');
  const [method, setMethod] = useState('zaincash');
  const [reference, setReference] = useState('');
  const top = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/agency/wallet/topup', { amount: Number(amount), method, reference });
      toast(tr('وصل طلب الشحن. يُضاف الرصيد بعد تأكيد استلام المبلغ.', 'Top-up request sent. The balance is added once we confirm the payment arrived.'));
      setReference(''); reload();
    } catch (x) { toast(err(x), true); }
  };
  return (
    <>
      <PageTitle title={tr('المحفظة المشتركة', 'Shared wallet')} />
      <PendingNotice />
      <div className="dash-cols">
        <Stat label={tr('الرصيد الحالي', 'Current balance')} value={data ? money(data.balance) : '—'} sub={tr('يستخدمه كل موظفي الوكالة', 'Used by everyone on your team')} />
        <form className="panel panel-pad stack" onSubmit={top}>
          <h3>{tr('طلب شحن المحفظة', 'Request a top-up')}</h3>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <div className="field grow"><label htmlFor="ta">{tr('المبلغ (دولار)', 'Amount (USD)')}</label><input id="ta" type="number" min={50} max={50000} value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
            <div className="field grow"><label htmlFor="tm">{tr('الطريقة', 'Method')}</label>
              <select id="tm" value={method} onChange={(e) => setMethod(e.target.value)}><option value="zaincash">ZainCash</option><option value="qicard">Qi Card</option><option value="fastpay">FastPay</option><option value="bank">{tr('تحويل مصرفي', 'Bank transfer')}</option></select></div>
          </div>
          <div className="field"><label htmlFor="tr">{tr('رقم العملية / المرجع (اختياري)', 'Payment reference (optional)')}</label><input id="tr" dir="ltr" value={reference} onChange={(e) => setReference(e.target.value)} /></div>
          <button className="btn btn-primary" disabled={data?.status !== 'active'}>{tr('إرسال الطلب', 'Send request')}</button>
          <p className="muted small">{tr('حوّل المبلغ بالطريقة المختارة ثم أرسل الطلب. يُضاف الرصيد بعد أن تؤكد الإدارة استلام المبلغ.', 'Send the money with the chosen method, then submit the request. The balance is added after the admin confirms the payment arrived.')}</p>
        </form>
      </div>
      {!!data?.pendingTopups.length && (
        <section className="panel" style={{ marginTop: '1rem' }}><div className="panel-pad"><h3>{tr('طلبات شحن قيد المراجعة', 'Top-ups awaiting confirmation')}</h3></div>
          <div className="tbl-wrap"><table className="tbl"><tbody>{data.pendingTopups.map((t) => <tr key={t.id}><td className="num"><b>{money(t.amount)}</b></td><td>{t.method}</td><td className="ltr small">{t.reference}</td><td className="small">{date(t.createdAt.slice(0, 10))}</td></tr>)}</tbody></table></div></section>
      )}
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
