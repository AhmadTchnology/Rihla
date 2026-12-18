import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Building2, CheckCircle2 } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { useAuth, homeFor } from '../lib/auth';

function Shell({ title, sub, children, aside }: { title: string; sub?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="page auth-page">
      <div className="container auth-grid">
        <div className="panel panel-pad auth-card">
          <h1>{title}</h1>
          {sub && <p className="muted">{sub}</p>}
          {children}
        </div>
        {aside}
      </div>
    </div>
  );
}

export function Login() {
  const { tr, err } = useI18n();
  const { login } = useAuth();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [f, setF] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try { const u = await login(f.email, f.password); nav(sp.get('next') || homeFor(u.role), { replace: true }); }
    catch (x) { setError(err(x)); }
    setBusy(false);
  };
  const demo = (email: string, password: string) => setF({ email, password });
  return (
    <Shell title={tr('تسجيل الدخول', 'Sign in')} sub={tr('للمسافرين ووكالات السفر والإدارة.', 'For travelers, agencies and admins.')}
      aside={
        <div className="panel panel-pad demo-box">
          <h3>{tr('حسابات تجريبية', 'Demo accounts')}</h3>
          <p className="muted small">{tr('اضغط لتعبئة الحقول.', 'Click to fill the form.')}</p>
          {[['admin@rihla.iq', 'Admin@12345', tr('مدير', 'Admin')], ['agency@rihla.iq', 'Agency@12345', tr('وكالة', 'Agency')], ['visitor@rihla.iq', 'Visitor@12345', tr('زائر', 'Visitor')]].map(([e, p, l]) => (
            <button key={e} type="button" className="demo-row" onClick={() => demo(e, p)}><b>{l}</b><span className="ltr muted small">{e}</span></button>
          ))}
        </div>
      }>
      <form className="stack" onSubmit={submit} noValidate>
        {error && <div className="alert alert-err" role="alert">{error}</div>}
        <div className="field"><label htmlFor="e">{tr('البريد الإلكتروني', 'Email')}</label><input id="e" type="email" dir="ltr" autoComplete="username" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></div>
        <div className="field"><label htmlFor="p">{tr('كلمة المرور', 'Password')}</label><input id="p" type="password" dir="ltr" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></div>
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? tr('جارٍ الدخول…', 'Signing in…') : tr('دخول', 'Sign in')}</button>
        <p className="small muted">{tr('ليس لديك حساب؟', 'No account yet?')} <Link className="link-more" to="/register">{tr('إنشاء حساب', 'Create one')}</Link> · <Link className="link-more" to="/agency/register">{tr('سجّل شركتك', 'Register your company')}</Link></p>
      </form>
    </Shell>
  );
}

export function Register() {
  const { tr, err } = useI18n();
  const { register } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await register({ ...f, phone: f.phone || undefined }); nav('/account', { replace: true }); } catch (x) { setError(err(x)); }
    setBusy(false);
  };
  return (
    <Shell title={tr('إنشاء حساب', 'Create an account')} sub={tr('لحفظ حجوزاتك وتتبّعها في مكان واحد.', 'Keep and track your bookings in one place.')}>
      <form className="stack" onSubmit={submit}>
        {error && <div className="alert alert-err" role="alert">{error}</div>}
        <div className="field"><label htmlFor="n">{tr('الاسم الكامل', 'Full name')}</label><input id="n" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} /></div>
        <div className="field"><label htmlFor="e">{tr('البريد الإلكتروني', 'Email')}</label><input id="e" type="email" dir="ltr" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></div>
        <div className="field"><label htmlFor="ph">{tr('الهاتف (اختياري)', 'Phone (optional)')}</label><input id="ph" type="tel" dir="ltr" autoComplete="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
        <div className="field"><label htmlFor="p">{tr('كلمة المرور (8 أحرف على الأقل)', 'Password (8+ characters)')}</label><input id="p" type="password" dir="ltr" autoComplete="new-password" minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></div>
        <button className="btn btn-primary btn-block" disabled={busy}>{tr('إنشاء الحساب', 'Create account')}</button>
        <p className="small muted">{tr('لديك حساب؟', 'Already registered?')} <Link className="link-more" to="/login">{tr('تسجيل الدخول', 'Sign in')}</Link></p>
      </form>
    </Shell>
  );
}

export function RegisterCompany() {
  const { tr, err } = useI18n();
  const { registerCompany } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ companyName: '', licenseNo: '', city: '', phone: '', name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const s = (k: keyof typeof f) => ({ value: f[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value }), required: true });
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await registerCompany(f); nav('/agency', { replace: true }); } catch (x) { setError(err(x)); }
    setBusy(false);
  };
  return (
    <Shell title={tr('سجّل شركتك', 'Register your company')} sub={tr('تُراجَع الطلبات خلال يوم عمل. بعد التفعيل تحصل على لوحة وكالة ومحفظة للفريق.', 'We review requests within one business day. Once active you get an agency dashboard and a team wallet.')}
      aside={
        <div className="panel panel-pad demo-box">
          <h3 className="row" style={{ gap: '.5rem' }}><Building2 size={20} />{tr('ماذا تحصل عليه الوكالة', 'What agencies get')}</h3>
          <ul className="stack" style={{ gap: '.6rem', marginTop: '.75rem' }}>
            {[tr('أسعار أقل من السعر العام', 'Rates below public prices'), tr('محفظة مشتركة للفريق', 'A shared team wallet'), tr('حجز المجاميع من قائمة أسماء', 'Group booking from a name list'), tr('حسابات لموظفيك', 'Accounts for your staff')].map((t) => (
              <li key={t} className="row" style={{ gap: '.5rem' }}><CheckCircle2 size={18} color="var(--ok)" />{t}</li>
            ))}
          </ul>
        </div>
      }>
      <form className="stack" onSubmit={submit}>
        {error && <div className="alert alert-err" role="alert">{error}</div>}
        <div className="form-grid">
          <div className="field full"><label htmlFor="cn">{tr('اسم الشركة', 'Company name')}</label><input id="cn" {...s('companyName')} /></div>
          <div className="field"><label htmlFor="ln">{tr('رقم الإجازة', 'License number')}</label><input id="ln" dir="ltr" {...s('licenseNo')} /></div>
          <div className="field"><label htmlFor="ct">{tr('المدينة', 'City')}</label><input id="ct" {...s('city')} /></div>
          <div className="field full"><label htmlFor="cp">{tr('هاتف الشركة', 'Company phone')}</label><input id="cp" type="tel" dir="ltr" {...s('phone')} /></div>
          <div className="field"><label htmlFor="on">{tr('اسم المسؤول', 'Account owner')}</label><input id="on" {...s('name')} /></div>
          <div className="field"><label htmlFor="oe">{tr('البريد الإلكتروني', 'Email')}</label><input id="oe" type="email" dir="ltr" {...s('email')} /></div>
          <div className="field full"><label htmlFor="op">{tr('كلمة المرور (8 أحرف على الأقل)', 'Password (8+ characters)')}</label><input id="op" type="password" dir="ltr" minLength={8} {...s('password')} /></div>
        </div>
        <button className="btn btn-primary btn-block" disabled={busy}>{tr('إرسال الطلب', 'Submit request')}</button>
      </form>
    </Shell>
  );
}
