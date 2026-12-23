import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plane, SlidersHorizontal, SearchX } from 'lucide-react';
import { SearchBox } from '../components/SearchBox';
import { TopBar } from '../components/ui';
import { useAsync } from '../lib/api';
import { useI18n, time, dur } from '../lib/i18n';
import { useAirports } from '../lib/meta';
import { saveDraft } from '../lib/draft';
import { useAuth } from '../lib/auth';
import { fetchFly4allFlights } from '../lib/fly4all';
import type { Cabin, FlightOffer, FlightSearch, Leg } from '../lib/types';

function LegRow({ leg, airline }: { leg: Leg; airline: string }) {
  const { tr, lang, date } = useI18n();
  return (
    <div className="leg">
      <div className="leg-air"><span className="air-badge">{leg.flightNo.slice(0, 2)}</span><div><div className="small">{airline}</div><small className="muted ltr">{leg.flightNo}</small></div></div>
      <div className="leg-time"><b className="num ltr">{time(leg.departAt)}</b><small className="muted">{leg.from} · {date(leg.departAt.slice(0, 10), 'day')}</small></div>
      <div className="leg-mid">
        <small className="muted num">{dur(leg.durationMin, lang)}</small>
        <div className="leg-line"><span /><Plane size={14} /></div>
        <small className={leg.stops ? 'stop' : 'muted'}>{leg.stops ? `${tr('توقف واحد', '1 stop')} · ${leg.via}` : tr('مباشرة', 'Direct')}</small>
      </div>
      <div className="leg-time"><b className="num ltr">{time(leg.arriveAt)}</b><small className="muted">{leg.to}</small></div>
    </div>
  );
}

function toFlightSearch(q: Record<string, string>, data: Awaited<ReturnType<typeof fetchFly4allFlights>>): FlightSearch {
  const pax = { adults: +(q.adults || 1) || 1, children: +(q.children || 0) || 0, infants: +(q.infants || 0) || 0 };
  const totalPax = Math.max(1, pax.adults + pax.children + pax.infants);
  const offers: FlightOffer[] = (data.offers || []).map((o) => {
    const airlineName = o.airline || (o.flightNumbers[0] || 'Flight').slice(0, 2);
    const code = (o.flightNumbers[0] || airlineName || 'FL').slice(0, 2).toUpperCase();
    const departAt = o.departAt || `${data.date}T00:00:00`;
    const durationMin = o.durationMinutes ?? 0;
    const arriveAt = o.arriveAt || (durationMin ? new Date(Date.parse(departAt) + durationMin * 60000).toISOString().slice(0, 16) : departAt);
    return {
      id: o.id,
      airline: { code, nameEn: airlineName, nameAr: airlineName },
      outbound: {
        from: o.from,
        to: o.to,
        flightNo: o.flightNumbers[0] || `${code}000`,
        departAt,
        arriveAt,
        durationMin,
        stops: o.stops ?? 0,
      },
      perAdult: o.price / totalPax,
      price: o.price,
      publicPrice: o.price,
      currency: o.currency,
      deepLink: o.deepLink,
      source: 'fly4all',
    };
  });
  return {
    query: { from: q.from, to: q.to, date: q.date, returnDate: q.ret || undefined, adults: pax.adults, children: pax.children, infants: pax.infants, cabin: (q.cabin as Cabin) || 'economy' },
    offers,
    dateStrip: (data.dateStrip && data.dateStrip.length ? data.dateStrip : [{ date: data.date, price: offers.length ? Math.min(...offers.map((o) => o.price)) : null }]),
    agencyRate: false,
  };
}

export default function Flights() {
  const { tr, pick, money, lang, date } = useI18n();
  const [sp] = useSearchParams();
  const nav = useNavigate();
  const { agency } = useAuth();
  const airports = useAirports();
  const q = Object.fromEntries(sp.entries());
  const key = sp.toString();
  const valid = !!(q.from && q.to && q.date);
  const { data, error, loading } = useAsync(
    () => (valid ? fetchFly4allFlights({ from: q.from, to: q.to, date: q.date }).then((d) => toFlightSearch(q, d)) : Promise.resolve(null)),
    [key],
  );

  const [sort, setSort] = useState<'price' | 'fast' | 'early'>('price');
  const [stops, setStops] = useState<'any' | 'direct'>('any');
  const [off, setOff] = useState<string[]>([]);
  const [maxP, setMaxP] = useState<number | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const offers = data?.offers ?? [];
  const top = useMemo(() => Math.ceil(Math.max(0, ...offers.map((o) => o.price)) / 10) * 10, [offers]);
  const airlinesList = useMemo(() => [...new Map(offers.map((o) => [o.airline.code, o.airline])).values()], [offers]);
  const shown = useMemo(() => {
    const list = offers.filter((o) => (stops === 'direct' ? o.outbound.stops === 0 && (o.inbound?.stops ?? 0) === 0 : true)
      && (!off.length || off.includes(o.airline.code)) && (maxP === null || o.price <= maxP));
    const d = (o: FlightOffer) => o.outbound.durationMin + (o.inbound?.durationMin ?? 0);
    return list.sort((a, b) => sort === 'price' ? a.price - b.price : sort === 'fast' ? d(a) - d(b) : a.outbound.departAt.localeCompare(b.outbound.departAt));
  }, [offers, stops, off, maxP, sort]);

  const city = (c?: string) => { const a = airports.find((x) => x.code === c); return a ? pick(a, 'city') : c; };
  const select = (o: FlightOffer) => {
    if (!data) return;
    saveDraft({ kind: 'flight', query: data.query, offer: o });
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
          <label key={a.code}><input type="checkbox" checked={off.includes(a.code)} onChange={(e) => setOff(e.target.checked ? [...off, a.code] : off.filter((x) => x !== a.code))} />{pick(a, 'name')}</label>
        ))}
      </fieldset>
      <fieldset><legend>{tr('أعلى سعر', 'Max price')}: <b className="num">{money(maxP ?? top)}</b></legend>
        <input type="range" min={0} max={top || 1} step={10} value={maxP ?? top} onChange={(e) => setMaxP(Number(e.target.value))} aria-label={tr('أعلى سعر', 'Max price')} />
      </fieldset>
    </div>
  );

  return (
    <div className="page">
      {loading && <TopBar />}
      <div className="search-band"><div className="container">
        <SearchBox key={key} compact tab="flights" hideTabs flight={valid ? { from: q.from, to: q.to, date: q.date, returnDate: q.ret, adults: +q.adults || 1, children: +q.children || 0, infants: +q.infants || 0, cabin: (q.cabin as Cabin) || 'economy' } : undefined} />
      </div></div>
      <div className="container results">
        {!valid && <div className="empty panel"><h3>{tr('ابدأ ببحث عن رحلة', 'Start with a flight search')}</h3><p>{tr('اختر المغادرة والوجهة والتاريخ.', 'Choose where from, where to, and when.')}</p></div>}
        {valid && (
          <>
            <h1 className="res-title">{city(q.from)} {lang === 'ar' ? '←' : '→'} {city(q.to)}{q.ret ? ` ${lang === 'ar' ? '(ذهاب وعودة)' : '(round trip)'}` : ''}</h1>
            {data?.agencyRate && <div className="alert alert-info" style={{ marginBottom: '1rem' }}>{tr(`أسعار الوكالة مفعّلة: خصم ${agency?.discountPct}% عن السعر العام.`, `Agency rates are on: ${agency?.discountPct}% below public prices.`)}</div>}
            {data && (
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
                {loading && !data && Array.from({ length: 4 }, (_, i) => <div key={i} className="skel" style={{ height: 118, marginBottom: 12 }} />)}
                {error && <div className="alert alert-err">{tr('تعذّر البحث. ', 'Search failed. ')}{`${error.message}`}{error.message.includes('not_cached') ? ` ${tr('شغّل الكاش أولاً أو فعّل FLY4ALL_LIVE.', 'Run the scraper cache or enable FLY4ALL_LIVE.')}` : ''}</div>}
                {data && !shown.length && <div className="empty panel"><SearchX size={32} /><h3>{tr('لا توجد رحلات بهذه التصفية', 'No flights match these filters')}</h3><p>{tr('خفّف التصفية أو غيّر التاريخ.', 'Loosen the filters or change the date.')}</p></div>}
                {shown.map((o) => (
                  <article className="fcard" key={o.id}>
                    <div className="legs">
                      <LegRow leg={o.outbound} airline={pick(o.airline, 'name')} />
                      {o.inbound && <LegRow leg={o.inbound} airline={pick(o.airline, 'name')} />}
                    </div>
                    <div className="fprice">
                      {data?.agencyRate && o.publicPrice > o.price && <s className="muted small num">{money(o.publicPrice)}</s>}
                      <b className="num">{money(o.price)}</b>
                      <small className="muted">{(data?.query.adults ?? 1) + (data?.query.children ?? 0) + (data?.query.infants ?? 0) > 1 ? tr('لجميع المسافرين', 'all travelers') : tr('شامل الضرائب', 'taxes included')}</small>
                      <button className="btn btn-primary btn-sm" onClick={() => select(o)}>{tr('اختيار', 'Select')}</button>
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
