import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plane, SlidersHorizontal, SearchX, RefreshCw } from 'lucide-react';
import { SearchBox } from '../components/SearchBox';
import { TopBar } from '../components/ui';
import { useI18n, time, dur } from '../lib/i18n';
import { useAirports } from '../lib/meta';
import { saveDraft } from '../lib/draft';
import { useAuth } from '../lib/auth';
import { fetchFares } from '../lib/fly4all';
import type { FareLeg, FareList, FlightQuery } from '../lib/types';

/** Loads fares for one direction, surviving the "searching" phase of a live fetch. */
function useFares(from?: string, to?: string, date?: string) {
  const [state, setState] = useState<{ data: FareList | null; error: unknown; loading: boolean; searching: boolean }>({ data: null, error: null, loading: !!(from && to && date), searching: false });
  useEffect(() => {
    if (!from || !to || !date) { setState({ data: null, error: null, loading: false, searching: false }); return; }
    const ac = new AbortController();
    setState({ data: null, error: null, loading: true, searching: false });
    fetchFares({ from, to, date }, {
      signal: ac.signal,
      onSearching: () => setState((s) => (s.searching ? s : { ...s, searching: true })),
      onStale: (d) => setState((s) => ({ ...s, data: d })),
    }).then((data) => setState({ data, error: null, loading: false, searching: false }))
      .catch((error) => { if (!ac.signal.aborted) setState({ data: null, error, loading: false, searching: false }); });
    return () => ac.abort();
  }, [from, to, date]);
  return state;
}

function AirBadge({ leg }: { leg: FareLeg }) {
  const [broken, setBroken] = useState(false);
  const name = leg.airline ?? '';
  const initials = (leg.flightNos[0]?.slice(0, 2) || name.split(' ').map((w) => w[0]).join('').slice(0, 2) || 'FL').toUpperCase();
  if (leg.airlineLogo && !broken) return <img className="air-badge" src={leg.airlineLogo} alt={name} width={36} height={36} loading="lazy" onError={() => setBroken(true)} style={{ objectFit: 'contain', background: '#fff' }} />;
  return <span className="air-badge" aria-hidden>{initials}</span>;
}

function LegRow({ leg }: { leg: FareLeg }) {
  const { tr, lang, date } = useI18n();
  const stops = leg.stops ?? 0;
  const label = stops === 0 ? tr('مباشرة', 'Direct')
    : `${stops === 1 ? tr('توقف واحد', '1 stop') : tr(`${stops} توقفات`, `${stops} stops`)}${leg.via.length ? ` · ${leg.via.join(', ')}` : ''}`;
  return (
    <div className="leg">
      <div className="leg-air"><AirBadge leg={leg} /><div><div className="small">{leg.airline ?? tr('رحلة', 'Flight')}</div><small className="muted ltr">{leg.flightNos.join(' · ')}</small></div></div>
      <div className="leg-time"><b className="num ltr">{time(leg.departAt)}</b><small className="muted">{leg.from} · {date((leg.departAt ?? leg.date).slice(0, 10), 'day')}</small></div>
      <div className="leg-mid">
        <small className="muted num">{dur(leg.durationMin, lang)}</small>
        <div className="leg-line"><span /><Plane size={14} /></div>
        <small className={stops ? 'stop' : 'muted'}>{label}</small>
      </div>
      <div className="leg-time"><b className="num ltr">{time(leg.arriveAt)}</b><small className="muted">{leg.to}</small></div>
    </div>
  );
}

const ago = (iso: string, tr: (ar: string, en: string) => string) => {
  const m = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (m < 60) return tr(`${m} دقيقة`, `${m} min`);
  const h = Math.round(m / 60);
  return h < 48 ? tr(`${h} ساعة`, `${h} h`) : tr(`${Math.round(h / 24)} يوم`, `${Math.round(h / 24)} days`);
};

export default function Flights() {
  const { tr, money, lang, date, err } = useI18n();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const { agency } = useAuth();
  const airports = useAirports();
  const q = Object.fromEntries(sp.entries());
  const key = sp.toString();
  const valid = !!(q.from && q.to && q.date);
  const round = !!q.ret;
  const query: FlightQuery = {
    from: q.from, to: q.to, date: q.date, returnDate: q.ret || undefined,
    adults: Math.max(1, +q.adults || 1), children: Math.max(0, +q.children || 0), infants: Math.max(0, +q.infants || 0),
  };
  const paying = query.adults + query.children;

  const out = useFares(valid ? q.from : undefined, q.to, q.date);
  const back = useFares(valid && round ? q.to : undefined, q.from, q.ret);

  // Round trip: pick the outbound flight first, then the return.
  const [chosen, setChosen] = useState<FareLeg | null>(null);
  useEffect(() => setChosen(null), [key]);
  const step = round && chosen ? 'ret' : 'out';
  const cur = step === 'ret' ? back : out;
  const data = cur.data;
  const base = chosen && step === 'ret' ? chosen.price : 0; // per-adult price already picked

  const [sort, setSort] = useState<'price' | 'fast' | 'early'>('price');
  const [stops, setStops] = useState<'any' | 'direct'>('any');
  const [off, setOff] = useState<string[]>([]);
  const [maxP, setMaxP] = useState<number | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  useEffect(() => { setOff([]); setMaxP(null); }, [step, key]);

  const offers = data?.offers ?? [];
  const top = useMemo(() => Math.ceil(Math.max(0, ...offers.map((o) => o.price + base)) / 10) * 10, [offers, base]);
  const airlinesList = useMemo(() => [...new Set(offers.map((o) => o.airline).filter((a): a is string => !!a))].sort(), [offers]);
  const shown = useMemo(() => {
    const list = offers.filter((o) => (stops === 'direct' ? (o.stops ?? 0) === 0 : true)
      && (!off.length || (o.airline && off.includes(o.airline))) && (maxP === null || o.price + base <= maxP));
    return [...list].sort((a, b) => sort === 'price' ? a.price - b.price : sort === 'fast' ? (a.durationMin ?? 1e9) - (b.durationMin ?? 1e9) : (a.departAt ?? '').localeCompare(b.departAt ?? ''));
  }, [offers, stops, off, maxP, sort, base]);

  const city = (c?: string) => { const a = airports.find((x) => x.code === c); return a ? (lang === 'ar' ? a.cityAr : a.cityEn) : c; };
  const select = (o: FareLeg) => {
    if (round && step === 'out') { setChosen(o); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    saveDraft({ kind: 'flight', query, outbound: round ? chosen! : o, inbound: round ? o : undefined });
    nav('/checkout');
  };
  const pickDate = (d: string) => {
    const p = new URLSearchParams(sp);
    const shift = (Date.parse(d) - Date.parse(q.date)) / 86400000;
    p.set('date', d);
    if (q.ret) p.set('ret', new Date(Date.parse(q.ret) + shift * 86400000).toISOString().slice(0, 10));
    nav(`/flights?${p}`);
  };

  const filters = (
    <div className="filters">
      <fieldset><legend>{tr('التوقفات', 'Stops')}</legend>
        {(['any', 'direct'] as const).map((s) => <label key={s}><input type="radio" name="stops" checked={stops === s} onChange={() => setStops(s)} />{s === 'any' ? tr('الكل', 'Any') : tr('مباشرة فقط', 'Direct only')}</label>)}
      </fieldset>
      <fieldset><legend>{tr('شركات الطيران', 'Airlines')}</legend>
        {airlinesList.map((a) => (
          <label key={a}><input type="checkbox" checked={off.includes(a)} onChange={(e) => setOff(e.target.checked ? [...off, a] : off.filter((x) => x !== a))} />{a}</label>
        ))}
      </fieldset>
      <fieldset><legend>{tr('أعلى سعر', 'Max price')}: <b className="num">{money(maxP ?? top)}</b></legend>
        <input type="range" min={0} max={top || 1} step={10} value={maxP ?? top} onChange={(e) => setMaxP(Number(e.target.value))} aria-label={tr('أعلى سعر', 'Max price')} />
      </fieldset>
    </div>
  );

  const heading = step === 'ret'
    ? <>{city(q.to)} {lang === 'ar' ? '←' : '→'} {city(q.from)} <small className="muted">· {tr('اختر رحلة العودة', 'Choose your return flight')}</small></>
    : <>{city(q.from)} {lang === 'ar' ? '←' : '→'} {city(q.to)}{round ? ` ${lang === 'ar' ? '(ذهاب وعودة – اختر رحلة الذهاب)' : '(round trip: choose your outbound flight)'}` : ''}</>;

  return (
    <div className="page">
      {cur.loading && <TopBar />}
      <div className="search-band"><div className="container">
        <SearchBox key={key} compact tab="flights" hideTabs flight={valid ? { from: q.from, to: q.to, date: q.date, returnDate: q.ret, adults: query.adults, children: query.children, infants: query.infants } : undefined} />
      </div></div>
      <div className="container results">
        {!valid && <div className="empty panel"><h3>{tr('ابدأ ببحث عن رحلة', 'Start with a flight search')}</h3><p>{tr('اختر المغادرة والوجهة والتاريخ.', 'Choose where from, where to, and when.')}</p></div>}
        {valid && (
          <>
            <h1 className="res-title">{heading}</h1>
            {step === 'ret' && chosen && (
              <div className="alert alert-info" style={{ marginBottom: '1rem' }}>
                <b>{tr('رحلة الذهاب:', 'Outbound:')}</b> {chosen.airline} {chosen.flightNos.join(', ')} · {date(chosen.date, 'day')} · {time(chosen.departAt)} · {money(chosen.price)}{' '}
                <button className="btn btn-link btn-sm" onClick={() => setChosen(null)}>{tr('تغيير', 'Change')}</button>
              </div>
            )}
            {data?.agencyRate && <div className="alert alert-info" style={{ marginBottom: '1rem' }}>{tr(`أسعار الوكالة مفعّلة: خصم ${agency?.discountPct}% عن السعر العام.`, `Agency rates are on: ${agency?.discountPct}% below public prices.`)}</div>}
            {query.infants > 0 && <div className="alert alert-info" style={{ marginBottom: '1rem' }}>{tr('أسعار الرضّع غير مشمولة هنا؛ سيؤكّد فريقنا سعرهم معك.', 'Infant fares are not included here; our team will confirm them with you.')}</div>}
            {data?.stale && (
              <div className="alert alert-info" style={{ marginBottom: '1rem' }}>
                <RefreshCw size={14} style={{ verticalAlign: '-2px' }} /> {tr(`آخر تحديث لهذه الأسعار قبل ${ago(data.fetchedAt, tr)}. نتحقق من السعر مجدداً قبل الحجز.`, `These fares were last updated ${ago(data.fetchedAt, tr)} ago. We re-check the price before you book.`)}
              </div>
            )}
            {step === 'out' && data && data.dateStrip.length > 0 && (
              <div className="datestrip" role="group" aria-label={tr('أسعار الأيام المجاورة', 'Nearby dates')}>
                {data.dateStrip.map((d) => (
                  <button key={d.date} disabled={d.price === null} data-on={d.date === q.date} onClick={() => pickDate(d.date)}>
                    <span>{date(d.date, 'day')}</span><b className="num">{d.price === null ? '—' : money(d.price)}</b>
                  </button>
                ))}
              </div>
            )}
            <div className="res-layout">
              <aside className="res-side">
                <button className="btn btn-outline filters-toggle" onClick={() => setFiltersOpen(!filtersOpen)} aria-expanded={filtersOpen}><SlidersHorizontal size={18} />{tr('تصفية', 'Filters')}</button>
                <div className="panel panel-pad filters-box" data-open={filtersOpen}>{filters}</div>
              </aside>
              <div className="res-main">
                <div className="sorts" role="tablist">
                  {([['price', tr('الأرخص', 'Cheapest')], ['fast', tr('الأسرع', 'Fastest')], ['early', tr('الأبكر', 'Earliest')]] as const).map(([k, l]) => (
                    <button key={k} role="tab" aria-selected={sort === k} onClick={() => setSort(k)}>{l}</button>
                  ))}
                  <span className="muted small grow" style={{ textAlign: 'end' }}>{shown.length} {tr('رحلة', 'flights')}</span>
                </div>
                {cur.loading && !data && (
                  <>
                    {cur.searching && <div className="alert alert-info" style={{ marginBottom: '1rem' }}>{tr('نجلب أحدث الأسعار من شركات الطيران… قد يستغرق ذلك حتى دقيقة.', 'Fetching live fares from the airlines… this can take up to a minute.')}</div>}
                    {Array.from({ length: 4 }, (_, i) => <div key={i} className="skel" style={{ height: 118, marginBottom: 12 }} />)}
                  </>
                )}
                {!!cur.error && <div className="alert alert-err">{err(cur.error)}</div>}
                {data && !shown.length && <div className="empty panel"><SearchX size={32} /><h3>{offers.length ? tr('لا توجد رحلات بهذه التصفية', 'No flights match these filters') : tr('لا توجد رحلات في هذا التاريخ', 'No flights on this date')}</h3><p>{offers.length ? tr('خفّف التصفية أو غيّر التاريخ.', 'Loosen the filters or change the date.') : tr('جرّب تاريخاً آخر من الشريط أعلاه.', 'Try another date from the strip above.')}</p></div>}
                {shown.map((o) => {
                  const perPerson = o.price + base;
                  return (
                    <article className="fcard" key={o.id}>
                      <div className="legs"><LegRow leg={o} /></div>
                      <div className="fprice">
                        {data?.agencyRate && o.publicPrice > o.price && <s className="muted small num">{money(o.publicPrice + (chosen?.publicPrice ?? 0))}</s>}
                        <b className="num">{money(perPerson)}</b>
                        <small className="muted">{tr('للمسافر الواحد، شامل الضرائب', 'per traveler, taxes included')}</small>
                        {paying > 1 && <small className="muted num">{tr('المجموع', 'Total')}: {money(perPerson * paying)}</small>}
                        <button className="btn btn-primary btn-sm" onClick={() => select(o)}>{round && step === 'out' ? tr('اختيار والمتابعة للعودة', 'Select & choose return') : tr('اختيار', 'Select')}</button>
                      </div>
                    </article>
                  );
                })}
                {data && !!shown.length && <p className="muted small" style={{ marginTop: '1rem' }}>{tr('الأسعار للدرجة الاقتصادية وتتغير بسرعة؛ نؤكّد السعر النهائي قبل إتمام الحجز.', 'Fares are for Economy and change quickly; we confirm the final price before you complete the booking.')}</p>}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
