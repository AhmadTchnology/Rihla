import { Suspense, lazy, type ReactNode } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { TopBar } from './components/ui';
import Home from './pages/Home';
import { useAuth } from './lib/auth';
import type { Role } from './lib/types';

const Flights = lazy(() => import('./pages/Flights'));
const Hotels = lazy(() => import('./pages/Hotels'));
const HotelDetail = lazy(() => import('./pages/HotelDetail'));
const Checkout = lazy(() => import('./pages/Checkout'));
const BookingPage = lazy(() => import('./pages/Booking'));
const Account = lazy(() => import('./pages/Account'));
const Service = lazy(() => import('./pages/Service'));
const Auth = () => import('./pages/Auth');
const Login = lazy(() => Auth().then((m) => ({ default: m.Login })));
const Register = lazy(() => Auth().then((m) => ({ default: m.Register })));
const RegisterCompany = lazy(() => Auth().then((m) => ({ default: m.RegisterCompany })));
const St = () => import('./pages/Static');
const About = lazy(() => St().then((m) => ({ default: m.About })));
const Contact = lazy(() => St().then((m) => ({ default: m.Contact })));
const Faq = lazy(() => St().then((m) => ({ default: m.Faq })));
const Legal = lazy(() => St().then((m) => ({ default: m.Legal })));
const NotFound = lazy(() => St().then((m) => ({ default: m.NotFound })));
const DashLayout = lazy(() => import('./dashboard/DashLayout'));
const Ad = () => import('./dashboard/admin');
const Ag = () => import('./dashboard/agency');
const AdminOverview = lazy(() => Ad().then((m) => ({ default: m.AdminOverview })));
const AdminPricing = lazy(() => Ad().then((m) => ({ default: m.AdminPricing })));
const AdminAgencies = lazy(() => Ad().then((m) => ({ default: m.AdminAgencies })));
const AdminBookings = lazy(() => Ad().then((m) => ({ default: m.AdminBookings })));
const AdminUsers = lazy(() => Ad().then((m) => ({ default: m.AdminUsers })));
const AdminRequests = lazy(() => Ad().then((m) => ({ default: m.AdminRequests })));
const AgencyOverview = lazy(() => Ag().then((m) => ({ default: m.AgencyOverview })));
const AgencyBook = lazy(() => Ag().then((m) => ({ default: m.AgencyBook })));
const AgencyGroups = lazy(() => Ag().then((m) => ({ default: m.AgencyGroups })));
const AgencyWallet = lazy(() => Ag().then((m) => ({ default: m.AgencyWallet })));
const AgencyTeam = lazy(() => Ag().then((m) => ({ default: m.AgencyTeam })));
const AgencyBookings = lazy(() => Ag().then((m) => ({ default: m.AgencyBookings })));

function Require({ role, children }: { role: Role; children: ReactNode }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <TopBar />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />;
  if (user.role !== role) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function Site() {
  const { pathname } = useLocation();
  return (<><Navbar /><main key={pathname.split('/')[1]}><Outlet /></main><Footer /></>);
}

export default function App() {
  const { pathname } = useLocation();
  // Scroll to top on route changes (not on query-only changes).
  useScrollTop(pathname);
  return (
    <Suspense fallback={<TopBar />}>
      <Routes>
        <Route element={<Site />}>
          <Route index element={<Home />} />
          <Route path="flights" element={<Flights />} />
          <Route path="hotels" element={<Hotels />} />
          <Route path="hotels/:id" element={<HotelDetail />} />
          <Route path="checkout" element={<Checkout />} />
          <Route path="booking/:ref" element={<BookingPage />} />
          <Route path="groups" element={<Service kind="groups" />} />
          <Route path="visa" element={<Service kind="visa" />} />
          <Route path="insurance" element={<Service kind="insurance" />} />
          <Route path="esim" element={<Service kind="esim" />} />
          <Route path="login" element={<Login />} />
          <Route path="register" element={<Register />} />
          <Route path="agency/register" element={<RegisterCompany />} />
          <Route path="account" element={<Account />} />
          <Route path="account/bookings" element={<Account />} />
          <Route path="about" element={<About />} />
          <Route path="contact" element={<Contact />} />
          <Route path="faq" element={<Faq />} />
          <Route path="legal/:doc" element={<Legal />} />
          <Route path="*" element={<NotFound />} />
        </Route>
        <Route path="admin" element={<Require role="admin"><DashLayout role="admin" /></Require>}>
          <Route index element={<AdminOverview />} />
          <Route path="pricing" element={<AdminPricing />} />
          <Route path="agencies" element={<AdminAgencies />} />
          <Route path="bookings" element={<AdminBookings />} />
          <Route path="users" element={<AdminUsers />} />
          <Route path="requests" element={<AdminRequests />} />
        </Route>
        <Route path="agency" element={<Require role="agency"><DashLayout role="agency" /></Require>}>
          <Route index element={<AgencyOverview />} />
          <Route path="book" element={<AgencyBook />} />
          <Route path="groups" element={<AgencyGroups />} />
          <Route path="wallet" element={<AgencyWallet />} />
          <Route path="team" element={<AgencyTeam />} />
          <Route path="bookings" element={<AgencyBookings />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

import { useEffect } from 'react';
function useScrollTop(p: string) { useEffect(() => { window.scrollTo(0, 0); }, [p]); }
