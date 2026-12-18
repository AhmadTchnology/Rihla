import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { BarChart3, BedDouble, Building2, ClipboardList, Home, LogOut, Menu, Percent, Plane, Users, UsersRound, Wallet, X, Globe, Inbox, Ticket } from 'lucide-react';
import { Logo } from '../components/Logo';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../lib/auth';

export default function DashLayout({ role }: { role: 'admin' | 'agency' }) {
  const { tr, lang, setLang, money } = useI18n();
  const { user, agency, logout } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const items = role === 'admin' ? [
    ['/admin', Home, tr('نظرة عامة', 'Overview'), true], ['/admin/pricing', Percent, tr('التسعير', 'Pricing'), false], ['/admin/agencies', Building2, tr('الوكالات', 'Agencies'), false],
    ['/admin/bookings', Ticket, tr('الحجوزات', 'Bookings'), false], ['/admin/users', Users, tr('المستخدمون', 'Users'), false], ['/admin/requests', Inbox, tr('الطلبات', 'Requests'), false],
  ] as const : [
    ['/agency', Home, tr('نظرة عامة', 'Overview'), true], ['/agency/book', Plane, tr('حجز جديد', 'New booking'), false], ['/agency/groups', UsersRound, tr('حجز مجموعة', 'Group booking'), false],
    ['/agency/wallet', Wallet, tr('المحفظة', 'Wallet'), false], ['/agency/team', Users, tr('الفريق', 'Team'), false], ['/agency/bookings', ClipboardList, tr('الحجوزات', 'Bookings'), false],
  ] as const;

  return (
    <div className="dash">
      <aside className="dash-side" data-open={open}>
        <div className="row between" style={{ padding: '0 .5rem' }}>
          <Link to="/"><Logo variant="color" height={44} /></Link>
          <button className="icon-btn dash-close" onClick={() => setOpen(false)} aria-label={tr('إغلاق', 'Close')}><X size={20} /></button>
        </div>
        <span className="badge badge-lime" style={{ alignSelf: 'flex-start', margin: '.5rem' }}>{role === 'admin' ? tr('لوحة الإدارة', 'Admin') : tr('لوحة الوكالة', 'Agency')}</span>
        <nav className="dash-nav" onClick={() => setOpen(false)}>
          {items.map(([to, Icon, label, end]) => <NavLink key={to} to={to} end={end}><Icon size={19} />{label}</NavLink>)}
          <hr />
          <Link to="/"><Globe size={19} />{tr('الموقع', 'Public site')}</Link>
          {role === 'agency' && <Link to="/hotels"><BedDouble size={19} />{tr('بحث الفنادق', 'Hotel search')}</Link>}
          {role === 'admin' && <Link to="/admin/pricing"><BarChart3 size={19} />{tr('قواعد الأسعار', 'Price rules')}</Link>}
        </nav>
        <div className="dash-user">
          <b>{user?.name}</b>
          <small className="muted">{role === 'agency' ? agency?.name : user?.email}</small>
          {role === 'agency' && agency && <small>{tr('الرصيد', 'Balance')}: <b className="num">{money(agency.walletBalance)}</b></small>}
          <div className="row" style={{ gap: '.4rem', marginTop: '.5rem' }}>
            <button className="btn btn-outline btn-sm" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}>{lang === 'ar' ? 'English' : 'العربية'}</button>
            <button className="btn btn-outline btn-sm" onClick={async () => { await logout(); nav('/'); }}><LogOut size={15} />{tr('خروج', 'Sign out')}</button>
          </div>
        </div>
      </aside>
      {open && <div className="drawer-back" onClick={() => setOpen(false)} />}
      <div className="dash-main">
        <div className="dash-mobilebar"><button className="icon-btn" onClick={() => setOpen(true)} aria-label={tr('القائمة', 'Menu')}><Menu size={22} /></button><Logo variant="color" height={34} /></div>
        <div className="dash-content"><Outlet /></div>
      </div>
    </div>
  );
}
