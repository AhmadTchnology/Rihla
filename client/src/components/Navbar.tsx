import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, Globe, LogOut, Menu, User as UserIcon, X, LayoutDashboard, Ticket, Check } from 'lucide-react';
import { Logo } from './Logo';
import { useI18n } from '../lib/i18n';
import { useAuth, homeFor } from '../lib/auth';
import { useClickAway } from './ui';

export function Navbar() {
  const { tr, lang, setLang, currency, setCurrency } = useI18n();
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const nav = useNavigate();
  const [scrolled, setScrolled] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [menu, setMenu] = useState<'lang' | 'user' | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  useClickAway(wrap, () => setMenu(null), menu !== null);

  const isHome = pathname === '/';
  useEffect(() => {
    let raf = 0;
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => setScrolled(window.scrollY > 24)); };
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => { window.removeEventListener('scroll', on); cancelAnimationFrame(raf); };
  }, []);
  useEffect(() => { setDrawer(false); setMenu(null); }, [pathname]);

  const solid = !isHome || scrolled || drawer;
  const links = [
    ['/flights', tr('الطيران', 'Flights')], ['/hotels', tr('الفنادق', 'Hotels')], ['/groups', tr('المجاميع السياحية', 'Group tours')],
    ['/visa', tr('التأشيرات', 'Visas')], ['/insurance', tr('التأمين', 'Insurance')], ['/esim', tr('شريحة eSIM', 'eSIM')],
  ] as const;

  return (
    <>
      <header className="nav" data-mode={solid ? 'solid' : 'clear'}>
        <div className="container">
          <button className="icon-btn burger" onClick={() => setDrawer(true)} aria-label={tr('القائمة', 'Menu')}><Menu size={24} /></button>
          <Link to="/" aria-label={tr('رحلة، الصفحة الرئيسية', 'Rihla home')}><Logo variant={solid ? 'color' : 'white'} /></Link>
          <nav className="nav-links" aria-label={tr('التنقل الرئيسي', 'Main')}>
            {links.map(([to, label]) => <NavLink key={to} to={to}>{label}</NavLink>)}
          </nav>
          <div className="nav-end" ref={wrap}>
            {(!user || user.role === 'visitor') && (
              <Link to="/agency/register" className="btn btn-co hide-md">{tr('سجّل شركتك', 'Register your company')}</Link>
            )}
            <div className="menu-wrap">
              <button className="menu-btn" aria-haspopup="menu" aria-expanded={menu === 'lang'} onClick={() => setMenu(menu === 'lang' ? null : 'lang')}>
                <Globe size={18} /><span className="hide-md">{lang === 'ar' ? 'العربية' : 'English'} · {currency}</span><ChevronDown size={14} />
              </button>
              {menu === 'lang' && (
                <div className="menu" role="menu">
                  <button role="menuitemradio" aria-checked={lang === 'ar'} onClick={() => setLang('ar')}>العربية {lang === 'ar' && <Check size={16} />}</button>
                  <button role="menuitemradio" aria-checked={lang === 'en'} onClick={() => setLang('en')}>English {lang === 'en' && <Check size={16} />}</button>
                  <hr />
                  <button role="menuitemradio" aria-checked={currency === 'USD'} onClick={() => setCurrency('USD')}>{tr('دولار أمريكي', 'US dollar')} (USD) {currency === 'USD' && <Check size={16} />}</button>
                  <button role="menuitemradio" aria-checked={currency === 'IQD'} onClick={() => setCurrency('IQD')}>{tr('دينار عراقي', 'Iraqi dinar')} (IQD) {currency === 'IQD' && <Check size={16} />}</button>
                </div>
              )}
            </div>
            {user ? (
              <div className="menu-wrap">
                <button className="menu-btn" aria-haspopup="menu" aria-expanded={menu === 'user'} onClick={() => setMenu(menu === 'user' ? null : 'user')}>
                  <UserIcon size={18} /><span className="hide-md">{user.name.split(' ')[0]}</span><ChevronDown size={14} />
                </button>
                {menu === 'user' && (
                  <div className="menu" role="menu">
                    <div className="who">{user.email}</div>
                    <Link role="menuitem" to={homeFor(user.role)}><LayoutDashboard size={17} />{user.role === 'visitor' ? tr('حسابي', 'My account') : tr('لوحة التحكم', 'Dashboard')}</Link>
                    <Link role="menuitem" to="/account/bookings"><Ticket size={17} />{tr('حجوزاتي', 'My bookings')}</Link>
                    <hr />
                    <button role="menuitem" onClick={async () => { await logout(); nav('/'); }}><LogOut size={17} />{tr('تسجيل الخروج', 'Sign out')}</button>
                  </div>
                )}
              </div>
            ) : (
              <Link to="/login" className="btn btn-login">{tr('تسجيل الدخول', 'Sign in')}</Link>
            )}
          </div>
        </div>
      </header>
      {drawer && (
        <>
          <div className="drawer-back" onClick={() => setDrawer(false)} />
          <aside className="drawer" aria-label={tr('القائمة', 'Menu')}>
            <button className="icon-btn" style={{ alignSelf: 'flex-end' }} onClick={() => setDrawer(false)} aria-label={tr('إغلاق', 'Close')}><X size={22} /></button>
            {links.map(([to, label]) => <Link key={to} to={to}>{label}</Link>)}
            <Link to="/account/bookings">{tr('تتبّع الحجز', 'Track a booking')}</Link>
            <Link to="/contact">{tr('تواصل معنا', 'Contact us')}</Link>
            <Link to="/agency/register" className="btn btn-primary" style={{ marginTop: '1rem' }}>{tr('سجّل شركتك', 'Register your company')}</Link>
          </aside>
        </>
      )}
    </>
  );
}
