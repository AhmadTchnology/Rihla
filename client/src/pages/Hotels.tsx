import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { SearchX, SlidersHorizontal } from 'lucide-react';
import { SearchBox } from '../components/SearchBox';
import { HotelArt, Stars, TopBar, amenityLabel } from '../components/ui';
import { api, qs, useAsync } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useAuth } from '../lib/auth';
import type { Amenity, HotelSearch } from '../lib/types';

export default function Hotels() {
  const { tr, pick, money, lang, date } = useI18n();
  const [sp] = useSearchParams();
  const { agency } = useAuth();
  const q = Object.fromEntries(sp.entries());
  const valid = !!(q.city && q.in && q.out);
  const apiQs = qs({ cityId: q.city, checkIn: q.in, checkOut: q.out, rooms: q.rooms, guests: q.guests });
  const { data, error, loading } = useAsync(() => (valid ? api.get<HotelSearch>(`/hotels/search?${apiQs}`) : Promise.resolve(null)), [apiQs]);

  const [stars, setStars] = useState<number[]>([]);
  const [am, setAm] = useState<Amenity[]>([]);
  const [sort, setSort] = useState<'rec' | 'price' | 'rating'>('rec');
  const [open, setOpen] = useState(false);

  const shown = useMemo(() => {
    const l = (data?.hotels ?? []).filter((h) => (!stars.length || stars.includes(h.stars)) && am.every((a) => h.amenities.includes(a)));
    return l.sort((a, b) => sort === 'price' ? a.total - b.total : sort === 'rating' ? b.rating - a.rating : b.reviews - a.reviews);
  }, [data, stars, am, sort]);
  const toggle = <T,>(arr: T[], v: T, set: (x: T[]) => void) => set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const common: Amenity[] = ['breakfast', 'pool', 'wifi', 'parking', 'family', 'shuttle'];

  return (
    <div className="page">
      {loading && <TopBar />}
      <div className="search-band"><div className="container">
        <SearchBox key={apiQs} compact tab="hotels" hideTabs hotel={valid ? { cityId: q.city, checkIn: q.in, checkOut: q.out, rooms: +q.rooms || 1, guests: +q.guests || 2 } : undefined} />
      </div></div>
      <div className="container results">
        {!valid && <div className="empty panel"><h3>{tr('ابدأ ببحث عن فندق', 'Start with a hotel search')}</h3><p>{tr('اختر المدينة وتاريخ الوصول والمغادرة.', 'Choose a city and your dates.')}</p></div>}
        {valid && (
          <>
            <h1 className="res-title">{data ? `${tr('فنادق في', 'Hotels in')} ${pick(data.city, '')}` : tr('فنادق', 'Hotels')}</h1>
            {data && <p className="muted" style={{ marginBottom: '1rem' }}>{date(q.in)} – {date(q.out)} · {data.nights} {tr('ليالٍ', 'nights')}</p>}
            {data?.agencyRate && <div className="alert alert-info" style={{ marginBottom: '1rem' }}>{tr(`أسعار الوكالة مفعّلة: خصم ${agency?.discountPct}%.`, `Agency rates are on: ${agency?.discountPct}% off.`)}</div>}
            <div className="res-layout">
              <aside className="res-side">
                <button className="btn btn-outline filters-toggle" onClick={() => setOpen(!open)} aria-expanded={open}><SlidersHorizontal size={18} />{tr('تصفية', 'Filters')}</button>
                <div className="panel panel-pad filters-box" data-open={open}>
                  <div className="filters">
                    <fieldset><legend>{tr('عدد النجوم', 'Stars')}</legend>
                      {[5, 4, 3].map((s) => <label key={s}><input type="checkbox" checked={stars.includes(s)} onChange={() => toggle(stars, s, setStars)} /><Stars n={s} /></label>)}
                    </fieldset>
                    <fieldset><legend>{tr('المرافق', 'Facilities')}</legend>
                      {common.map((a) => <label key={a}><input type="checkbox" checked={am.includes(a)} onChange={() => toggle(am, a, setAm)} />{amenityLabel[a][lang === 'ar' ? 0 : 1]}</label>)}
                    </fieldset>
                  </div>
                </div>
              </aside>
              <div className="res-main">
                <div className="sorts" role="tablist">
                  {([['rec', tr('الموصى به', 'Recommended')], ['price', tr('الأرخص', 'Cheapest')], ['rating', tr('الأعلى تقييماً', 'Top rated')]] as const).map(([k, l]) => (
                    <button key={k} role="tab" aria-selected={sort === k} onClick={() => setSort(k)}>{l}</button>
                  ))}
                  <span className="muted small grow" style={{ textAlign: 'end' }}>{shown.length} {tr('فندق', 'hotels')}</span>
                </div>
                {loading && !data && Array.from({ length: 3 }, (_, i) => <div key={i} className="skel" style={{ height: 170, marginBottom: 12 }} />)}
                {error && <div className="alert alert-err">{error.message}</div>}
                {data && !shown.length && <div className="empty panel"><SearchX size={32} /><h3>{tr('لا توجد فنادق مطابقة', 'No matching hotels')}</h3><p>{tr('أزل بعض عوامل التصفية.', 'Remove a few filters.')}</p></div>}
                {shown.map((h) => (
                  <article className="hrow" key={h.id}>
                    <div className="hrow-art"><HotelArt hue={h.hue} name={pick(h, 'name')} /></div>
                    <div className="hrow-info">
                      <Stars n={h.stars} />
                      <h2>{pick(h, 'name')}</h2>
                      <p className="muted small">{pick(h, 'area')}</p>
                      <p className="row wrap small" style={{ gap: '.35rem', marginTop: '.4rem' }}>
                        {h.amenities.slice(0, 5).map((a) => <span key={a} className="badge">{amenityLabel[a][lang === 'ar' ? 0 : 1]}</span>)}
                      </p>
                    </div>
                    <div className="hrow-price">
                      <span className="badge badge-teal num">{h.rating.toFixed(1)} · {h.reviews.toLocaleString(lang === 'ar' ? 'ar-IQ-u-nu-latn' : 'en-US')} {tr('تقييم', 'reviews')}</span>
                      <div>
                        {data?.agencyRate && h.publicTotal > h.total && <s className="muted small num">{money(h.publicTotal)}</s>}
                        <b className="num big">{money(h.total)}</b>
                        <small className="muted" style={{ display: 'block' }}>{data?.nights} {tr('ليالٍ', 'nights')} · {tr('شامل الضرائب', 'taxes incl.')}</small>
                      </div>
                      <Link className="btn btn-primary btn-sm" to={`/hotels/${h.id}?${qs({ in: q.in, out: q.out, rooms: q.rooms || 1, guests: q.guests || 2 })}`}>{tr('عرض الغرف', 'View rooms')}</Link>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
