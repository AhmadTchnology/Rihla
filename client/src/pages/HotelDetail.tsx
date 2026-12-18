import { useNavigate, useParams, useSearchParams, Link } from 'react-router-dom';
import { BedDouble, Check, Coffee, Users, X } from 'lucide-react';
import { HotelArt, Stars, TopBar, amenityLabel } from '../components/ui';
import { api, qs, useAsync } from '../lib/api';
import { useI18n, addDays, todayStr } from '../lib/i18n';
import { saveDraft } from '../lib/draft';
import type { HotelDetail as HD, RoomPriced } from '../lib/types';

export default function HotelDetail() {
  const { id } = useParams();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const { tr, pick, money, lang, date, err } = useI18n();
  const q = { checkIn: sp.get('in') ?? addDays(todayStr(), 14), checkOut: sp.get('out') ?? addDays(todayStr(), 17), rooms: sp.get('rooms') ?? '1', guests: sp.get('guests') ?? '2' };
  const key = qs(q);
  const { data, error, loading } = useAsync(() => api.get<HD>(`/hotels/${id}?${key}`), [id, key]);

  const book = (room: RoomPriced) => {
    if (!data) return;
    const { rooms: _r, ...hotel } = data.hotel;
    saveDraft({ kind: 'hotel', query: { checkIn: q.checkIn, checkOut: q.checkOut, rooms: +q.rooms, guests: +q.guests }, hotel, room, cityName: { en: data.city.en, ar: data.city.ar } });
    nav('/checkout');
  };

  if (error) return <div className="page container"><div className="alert alert-err" style={{ marginTop: '2rem' }}>{err(error)} <Link to="/hotels" className="link-more">{tr('العودة للبحث', 'Back to search')}</Link></div></div>;
  const h = data?.hotel;
  return (
    <div className="page">
      {loading && <TopBar />}
      <div className="container" style={{ paddingBlock: '1.5rem 0' }}>
        {!h ? <div className="skel" style={{ height: 320 }} /> : (
          <>
            <div className="hd-banner"><HotelArt hue={h.hue} name={pick(h, 'name')} /></div>
            <div className="hd-head">
              <div>
                <Stars n={h.stars} />
                <h1>{pick(h, 'name')}</h1>
                <p className="muted">{pick(h, 'area')}، {pick(data.city, '')}</p>
              </div>
              <span className="badge badge-teal num" style={{ fontSize: '1rem' }}>{h.rating.toFixed(1)} · {h.reviews} {tr('تقييم', 'reviews')}</span>
            </div>
            <p className="muted" style={{ marginBottom: '1rem' }}>{date(q.checkIn, 'day')} – {date(q.checkOut, 'day')} · {q.rooms} {tr('غرفة', 'room')} · {q.guests} {tr('ضيف', 'guests')}</p>
            <div className="row wrap" style={{ gap: '.4rem', marginBottom: '1.75rem' }}>
              {h.amenities.map((a) => <span key={a} className="badge"><Check size={13} />{amenityLabel[a][lang === 'ar' ? 0 : 1]}</span>)}
            </div>
            <h2 style={{ fontSize: '1.3rem', marginBottom: '.75rem' }}>{tr('الغرف المتاحة', 'Available rooms')}</h2>
            <div className="rooms">
              {h.rooms.map((r) => (
                <div className="room panel" key={r.id}>
                  <div className="grow">
                    <h3>{pick(r, 'name')}</h3>
                    <p className="muted small row" style={{ gap: '1rem', marginTop: '.25rem' }}>
                      <span className="row" style={{ gap: '.3rem' }}><BedDouble size={15} />{pick(r, 'beds')}</span>
                      <span className="row" style={{ gap: '.3rem' }}><Users size={15} />{tr('حتى', 'Up to')} {r.sleeps}</span>
                    </p>
                    <p className="small row wrap" style={{ gap: '1rem', marginTop: '.5rem' }}>
                      <span className="row" style={{ gap: '.3rem', color: r.breakfast ? 'var(--ok)' : 'var(--ink-3)' }}>{r.breakfast ? <Coffee size={15} /> : <X size={15} />}{r.breakfast ? tr('الإفطار مشمول', 'Breakfast included') : tr('بدون إفطار', 'No breakfast')}</span>
                      <span className="row" style={{ gap: '.3rem', color: r.refundable ? 'var(--ok)' : 'var(--ink-3)' }}>{r.refundable ? <Check size={15} /> : <X size={15} />}{r.refundable ? tr('إلغاء مجاني', 'Free cancellation') : tr('غير قابل للاسترداد', 'Non-refundable')}</span>
                    </p>
                  </div>
                  <div className="fprice">
                    {data.agencyRate && r.publicTotal > r.total && <s className="muted small num">{money(r.publicTotal)}</s>}
                    <b className="num">{money(r.total)}</b>
                    <small className="muted">{r.nights} {tr('ليالٍ', 'nights')} · {money(r.nightlyShown)} / {tr('ليلة', 'night')}</small>
                    <button className="btn btn-primary btn-sm" onClick={() => book(r)}>{tr('احجز', 'Reserve')}</button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
