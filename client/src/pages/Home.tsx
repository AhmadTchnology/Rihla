import { Link, useNavigate } from 'react-router-dom';
import { BadgeCheck, Headset, Receipt, Wallet, Users, Percent, FileSpreadsheet, ArrowLeft, ArrowRight, Clock } from 'lucide-react';
import { HeroSlides } from '../components/HeroSlides';
import { SearchBox } from '../components/SearchBox';
import { api, qs, useAsync } from '../lib/api';
import { useAirports } from '../lib/meta';
import { useI18n, addDays, todayStr } from '../lib/i18n';

interface Dest { code: string; cityEn: string; cityAr: string; countryEn: string; countryAr: string; from: number | null }
interface HomeData { destinations: Dest[]; hotels: unknown[]; hotelsSoon?: boolean }

export default function Home() {
  const { tr, pick, money, lang } = useI18n();
  const nav = useNavigate();
  const airports = useAirports();
  const { data } = useAsync(() => api.get<HomeData>('/content/home'), []);
  // A proxy hiccup can return an empty/non-JSON body (api.ts then yields []); never assume the shape.
  const cachedDestinations = Array.isArray(data?.destinations) ? data.destinations : null;
  const destinations = cachedDestinations && [
    ...cachedDestinations,
    ...['BEY', 'IKA', 'MHD', 'SYZ', 'IFN'].flatMap((code) => {
      if (cachedDestinations.some((d) => d.code === code)) return [];
      const a = airports.find((candidate) => candidate.code === code);
      return a ? [{ code: a.code, cityEn: a.cityEn, cityAr: a.cityAr, countryEn: a.countryEn, countryAr: a.countryAr, from: null }] : [];
    }),
  ];
  const Arrow = lang === 'ar' ? ArrowLeft : ArrowRight;
  const d0 = addDays(todayStr(), 21);

  const facts = [
    [Receipt, tr('السعر شامل الضرائب', 'Taxes included in every price'), tr('ما تراه في النتائج هو ما تدفعه.', 'The price in the results is the price you pay.')],
    [BadgeCheck, tr('تأكيد فوري للحجز', 'Instant booking confirmation'), tr('يصلك رقم الحجز مباشرة، ويتولى فريقنا إصدار التذاكر.', 'You get your booking reference right away, and our team issues the tickets.')],
    [Wallet, tr('دفع محلي', 'Local payment'), tr('زين كاش وكي كارد وفاست باي وتحويل مصرفي، نرتّبها معك بعد الحجز.', 'ZainCash, Qi Card, FastPay or bank transfer, arranged with you after booking.')],
    [Headset, tr('دعم بالعربية', 'Support in Arabic'), tr('فريق يرد على واتساب والهاتف.', 'A team on WhatsApp and phone.')],
  ] as const;

  return (
    <>
      <section className="hero">
        <HeroSlides />
        <div className="container hero-inner">
          <h1>{tr('رحلات وفنادق من العراق إلى العالم، بسعر واضح من أول بحث', 'Flights and hotels from Iraq, with the full price shown from the first search')}</h1>
          <p className="lead">{tr('قارن، اختر، وادفع بالطريقة التي تناسبك.', 'Compare, choose, and pay the way you prefer.')}</p>
          <SearchBox />
        </div>
      </section>

      <section className="facts">
        <div className="container facts-grid">
          {facts.map(([Icon, t, s]) => (
            <div className="fact" key={t}><Icon size={22} /><div><strong>{t}</strong><p className="muted small">{s}</p></div></div>
          ))}
        </div>
      </section>

      <section className="section">
        <div className="container">
          <div className="section-head">
            <div><h2>{tr('وجهات من بغداد', 'Popular from Baghdad')}</h2><p className="muted">{tr('الأسعار تظهر عند توفرها، ويمكنك البحث عن أي وجهة.', 'Fares appear when available; you can search for any destination.')}</p></div>
            <Link to="/flights" className="link-more">{tr('كل الوجهات', 'All destinations')}</Link>
          </div>
          <div className="dest-grid">
            {(destinations ?? Array.from({ length: 8 }, () => null)).map((d, i) => d ? (
              <button key={d.code} className="dest" data-i={i}
                onClick={() => nav(`/flights?${qs({ from: 'BGW', to: d.code, date: d0, adults: 1, children: 0, infants: 0 })}`)}>
                <span className="dest-name">{pick(d, 'city')}</span>
                <span className="dest-country">{pick(d, 'country')}</span>
                {d.from != null
                  ? <span className="dest-price">{tr('من', 'from')} <b className="num">{money(d.from)}</b></span>
                  : <span className="dest-price">{tr('ابحث عن الأسعار', 'Search fares')}</span>}
              </button>
            ) : <div key={i} className="skel dest-skel" />)}
          </div>
          {destinations && destinations.length === 0 && (
            <div className="empty panel" style={{ marginTop: '1rem' }}>
              <Clock size={28} />
              <h3>{tr('أسعار الوجهات قادمة قريباً', 'Destination prices are coming soon')}</h3>
              <p className="muted">{tr('يمكنك البحث عن رحلتك الآن، وستظهر أسعار الوجهات هنا بعد أول تحديث للأسعار.', 'You can search for your flight now; destination prices appear here after the first fare update.')}</p>
            </div>
          )}
        </div>
      </section>

      <section className="section" style={{ paddingTop: 0 }}>
        <div className="container">
          <div className="section-head">
            <div><h2>{tr('الفنادق', 'Hotels')}</h2></div>
          </div>
          <div className="empty panel">
            <Clock size={28} />
            <h3>{tr('حجوزات الفنادق قادمة قريباً', 'Hotel bookings are coming soon')}</h3>
            <p className="muted">{tr('نعمل على توفير أفضل أسعار الفنادق لك. حالياً يمكنك حجز الطيران فقط.', 'We are working on bringing you the best hotel rates. For now, flight booking is available.')}</p>
          </div>
        </div>
      </section>

      <section className="section" style={{ paddingTop: 0 }}>
        <div className="container svc-row">
          {([['/groups', tr('المجاميع السياحية', 'Group tours'), tr('عمرة وزيارات وجولات منظمة بأسعار الفرد.', 'Umrah, pilgrimage and guided tours, priced per person.')],
            ['/visa', tr('التأشيرات', 'Visas'), tr('نرتّب المستندات ونتابع الطلب حتى الإصدار.', 'We prepare the documents and follow the application.')],
            ['/insurance', tr('تأمين السفر', 'Travel insurance'), tr('خطط تقبلها سفارات شنغن.', 'Plans accepted for Schengen visas.')],
            ['/esim', 'eSIM', tr('إنترنت فور الوصول بدون شريحة.', 'Data on arrival, no physical SIM.')]] as const).map(([to, t, s]) => (
            <Link to={to} key={to} className="svc"><h3>{t}</h3><p className="muted small">{s}</p><Arrow size={18} /></Link>
          ))}
        </div>
      </section>

      <section className="agency-band">
        <div className="container band-grid">
          <div>
            <h2>{tr('لوكالات السفر والشركات', 'For travel agencies and companies')}</h2>
            <p>{tr('سجّل شركتك لتحصل على أسعار الوكالات، ومحفظة مشتركة للفريق، وأدوات لحجز المجاميع.', 'Register your company for agency rates, a shared team wallet, and tools for group bookings.')}</p>
            <div className="row wrap" style={{ marginTop: '1.5rem' }}>
              <Link to="/agency/register" className="btn btn-lime">{tr('سجّل شركتك', 'Register your company')}</Link>
              <Link to="/login" className="btn btn-ghost" style={{ color: '#fff' }}>{tr('لدي حساب وكالة', 'I have an agency account')}</Link>
            </div>
          </div>
          <ul className="band-list">
            <li><Percent size={20} />{tr('أسعار أقل من السعر العام، تحدّدها لكل وكالة', 'Rates below public prices, set per agency')}</li>
            <li><Wallet size={20} />{tr('محفظة واحدة للفريق مع سجل كامل للحركات', 'One wallet for the team, with a full ledger')}</li>
            <li><Users size={20} />{tr('حجز مجموعة كاملة من قائمة أسماء', 'Book a whole group from a passenger list')}</li>
            <li><FileSpreadsheet size={20} />{tr('كشف بكل حجوزات الوكالة', 'A statement of every agency booking')}</li>
          </ul>
        </div>
      </section>
    </>
  );
}
