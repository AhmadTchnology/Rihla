import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeftRight, BedDouble, CalendarDays, ChevronLeft, ChevronRight, MapPin, Minus, Plane, PlaneTakeoff, Plus, Search, Users } from 'lucide-react';
import { useI18n, todayStr, addDays } from '../lib/i18n';
import { qs } from '../lib/api';
import { useAirports, useHotelCities } from '../lib/meta';
import { useClickAway } from './ui';
import type { Airport } from '../lib/types';

export interface Opt { value: string; label: string; sub: string; search: string; code?: string; city?: string; country?: string; countryCode?: string; major?: boolean }

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f\u064B-\u065F]/g, '').replace(/ٱ/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
const HOME = ['BGW', 'EBL', 'BSR', 'NJF', 'ISU', 'IST', 'DXB', 'IKA', 'MHD', 'BEY', 'AMM', 'CAI'];

export function airportOptions(airports: Airport[], lang: 'ar' | 'en'): Opt[] {
  return airports.map((a) => {
    const city = lang === 'ar' ? a.cityAr : a.cityEn;
    const country = lang === 'ar' ? a.countryAr : a.countryEn;
    return {
      value: a.code, code: a.code, city: norm(`${a.cityEn} ${a.cityAr}`), country, countryCode: a.countryCode, major: a.major,
      label: `${city} (${a.code})`, sub: `${a.nameEn}, ${country}`,
      search: norm(`${a.code} ${a.cityEn} ${a.cityAr} ${a.countryEn} ${a.countryAr} ${a.nameEn}`),
    };
  });
}

/** Exact code, then city prefix, then anything else; major airports first within each. */
function rank(o: Opt, s: string) {
  const base = o.code?.toLowerCase() === s ? 0 : o.city?.split(' ').some((w) => w.startsWith(s)) ? 2 : 4;
  return base + (o.major ? 0 : 1);
}

export function Combo({ label, value, onChange, options, placeholder, icon, error }: {
  label: string; value: string; onChange: (v: string) => void; options: Opt[]; placeholder: string; icon: ReactNode; error?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const id = useRef(`cb${Math.random().toString(36).slice(2, 7)}`).current;
  const sel = options.find((o) => o.value === value);
  const { tr, lang } = useI18n();
  const [country, setCountry] = useState('');
  // With nothing typed: popular airports, then every country. Choosing a country lists its airports.
  const list = useMemo<Opt[]>(() => {
    const s = norm(q.trim());
    if (s) return options.filter((o) => o.search.includes(s)).sort((a, b) => rank(a, s) - rank(b, s)).slice(0, 60);
    if (!options.some((o) => o.countryCode)) return options.slice(0, 20);
    const row = (value: string, label: string, sub = ''): Opt => ({ value, label, sub, search: '' });
    if (country) {
      return [row('back:', tr('كل الدول', 'All countries')),
        ...options.filter((o) => o.countryCode === country).sort((a, b) => Number(b.major) - Number(a.major) || a.label.localeCompare(b.label, lang))];
    }
    const counts = new Map<string, [string, number]>();
    for (const o of options) counts.set(o.countryCode!, [o.country!, (counts.get(o.countryCode!)?.[1] ?? 0) + 1]);
    const countries = [...counts].sort((a, b) => Number(b[0] === 'IQ') - Number(a[0] === 'IQ') || a[1][0].localeCompare(b[1][0], lang))
      .map(([cc, [name, n]]) => row(`cc:${cc}`, name, `${n} ${tr('مطار', n === 1 ? 'airport' : 'airports')}`));
    return [...HOME.flatMap((c) => options.find((o) => o.value === c) ?? []), ...countries];
  }, [q, options, country, lang, tr]);

  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => { listRef.current?.querySelector('[data-hi="true"]')?.scrollIntoView({ block: 'nearest' }); }, [hi]);
  useEffect(() => { listRef.current?.scrollTo(0, 0); }, [country]);

  const pick = (o: Opt) => {
    if (o.value.startsWith('cc:') || o.value === 'back:') { setCountry(o.value === 'back:' ? '' : o.value.slice(3)); setHi(0); return; }
    onChange(o.value); setOpen(false); setQ('');
  };
  return (
    <div className="field combo">
      <label htmlFor={id}>{label}</label>
      <div className="input-icon">
        {icon}
        <input
          id={id} role="combobox" aria-expanded={open} aria-controls={`${id}-l`} aria-autocomplete="list" autoComplete="off"
          placeholder={placeholder} value={open ? q : sel?.label ?? ''} aria-invalid={!!error}
          onFocus={(e) => { setOpen(true); setQ(''); setHi(0); setCountry(''); e.currentTarget.select(); }}
          onClick={() => setOpen(true)}
          onChange={(e) => { setQ(e.target.value); setHi(0); setOpen(true); }}
          onBlur={() => setOpen(false)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setHi((h) => Math.min(h + 1, list.length - 1)); }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
            else if (e.key === 'Enter' && open && list[hi]) { e.preventDefault(); pick(list[hi]); }
            else if (e.key === 'Escape') setOpen(false);
          }}
        />
      </div>
      {error && <span className="err">{error}</span>}
      {open && list.length > 0 && (
        <ul ref={listRef} className="pop combo-list" id={`${id}-l`} role="listbox">
          {list.map((o, n) => (
            <li key={o.value} role="option" aria-selected={o.value === value} data-hi={n === hi}
              onMouseDown={(e) => { e.preventDefault(); pick(o); }} onMouseEnter={() => setHi(n)}>
              <MapPin size={16} /><span className="grow"><strong>{o.label}</strong><small>{o.sub}</small></span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const isoDate = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const parseIso = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return { y, m: m || 1, d: d || 1 }; };

function DateField({ label, value, min, onChange, disabled, error, placeholder }: {
  label: string; value: string; min?: string; onChange: (v: string) => void; disabled?: boolean; error?: string; placeholder?: string;
}) {
  const { lang, date: fmtDate, tr } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useClickAway(ref, () => setOpen(false), open);
  const today = todayStr();
  const selected = value && (!min || value >= min) ? value : '';
  const base = parseIso(selected || min || today);
  const [view, setView] = useState({ y: base.y, m: base.m });
  const id = useRef(`df${Math.random().toString(36).slice(2, 7)}`).current;

  const openPop = () => {
    if (disabled) return;
    const b = parseIso(selected || min || today);
    setView({ y: b.y, m: b.m });
    setOpen((o) => !o);
  };
  const PrevIcon = lang === 'ar' ? ChevronRight : ChevronLeft;
  const NextIcon = lang === 'ar' ? ChevronLeft : ChevronRight;

  const monthLabel = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-IQ-u-nu-latn' : 'en-GB', { month: 'long', year: 'numeric' }).format(new Date(view.y, view.m - 1, 1));
  const weekDays = useMemo(() => {
    const loc = lang === 'ar' ? 'ar-IQ-u-nu-latn' : 'en-GB';
    return Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(loc, { weekday: 'short' }).format(new Date(2024, 0, 7 + i)));
  }, [lang]);

  const firstDow = new Date(view.y, view.m - 1, 1).getDay(); // 0=Sun
  const daysInMonth = new Date(view.y, view.m, 0).getDate();
  const prevDays = new Date(view.y, view.m - 1, 0).getDate();
  const cells: { iso: string; day: number; outside: boolean }[] = [];
  for (let i = 0; i < 42; i++) {
    const dayNum = i - firstDow + 1;
    if (dayNum < 1) {
      const d = prevDays + dayNum;
      const pm = view.m === 1 ? 12 : view.m - 1;
      const py = view.m === 1 ? view.y - 1 : view.y;
      cells.push({ iso: isoDate(py, pm, d), day: d, outside: true });
    } else if (dayNum > daysInMonth) {
      const d = dayNum - daysInMonth;
      const nm = view.m === 12 ? 1 : view.m + 1;
      const ny = view.m === 12 ? view.y + 1 : view.y;
      cells.push({ iso: isoDate(ny, nm, d), day: d, outside: true });
    } else {
      cells.push({ iso: isoDate(view.y, view.m, dayNum), day: dayNum, outside: false });
    }
  }

  const moveMonth = (delta: number) => {
    const d = new Date(view.y, view.m - 1 + delta, 1);
    setView({ y: d.getFullYear(), m: d.getMonth() + 1 });
  };

  return (
    <div className="field date-field" ref={ref}>
      <span className="lbl" id={id}>{label}</span>
      <button type="button" className="input date-trigger" aria-labelledby={id} aria-haspopup="dialog" aria-expanded={open}
        aria-invalid={!!error} disabled={disabled} onClick={openPop}>
        <CalendarDays size={18} />
        <span data-placeholder={!selected || undefined}>{selected ? fmtDate(selected, 'short') : (placeholder ?? tr('اختر التاريخ', 'Choose date'))}</span>
      </button>
      {error && <span className="err">{error}</span>}
      {open && !disabled && (
        <div className="pop date-pop" role="dialog" aria-label={label}>
          <div className="date-head">
            <button type="button" className="date-nav" onClick={() => moveMonth(-1)} aria-label={tr('الشهر السابق', 'Previous month')}>
              <PrevIcon size={16} />
            </button>
            <div className="date-month">{monthLabel}</div>
            <button type="button" className="date-nav" onClick={() => moveMonth(1)} aria-label={tr('الشهر التالي', 'Next month')}>
              <NextIcon size={16} />
            </button>
          </div>
          <div className="date-week">{weekDays.map((w, i) => <span key={i}>{w}</span>)}</div>
          <div className="date-grid" role="grid">
            {cells.map((c) => {
              const isMinBlocked = !!min && c.iso < min;
              const isSelected = c.iso === selected;
              const isToday = c.iso === today;
              return (
                <button key={c.iso} type="button" role="gridcell" className="date-cell"
                  data-outside={c.outside || undefined} data-selected={isSelected || undefined} data-today={isToday || undefined}
                  disabled={isMinBlocked} aria-pressed={isSelected} aria-label={c.iso}
                  onClick={() => { onChange(c.iso); setOpen(false); }}>
                  {c.day}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function Counter({ label, sub, value, min, max, onChange }: { label: string; sub?: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <div className="counter">
      <div><div>{label}</div>{sub && <small className="muted">{sub}</small>}</div>
      <div className="step">
        <button type="button" className="icon-btn" disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={`- ${label}`}><Minus size={16} /></button>
        <output className="num" aria-live="polite">{value}</output>
        <button type="button" className="icon-btn" disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`+ ${label}`}><Plus size={16} /></button>
      </div>
    </div>
  );
}
export interface FlightInit { from?: string; to?: string; date?: string; returnDate?: string; adults?: number; children?: number; infants?: number }
export interface HotelInit { cityId?: string; checkIn?: string; checkOut?: string; rooms?: number; guests?: number }

export function SearchBox({ tab: tabProp, flight, hotel, compact, hideTabs, base }: {
  tab?: 'flights' | 'hotels'; flight?: FlightInit; hotel?: HotelInit; compact?: boolean; hideTabs?: boolean; base?: string;
}) {
  const { tr, lang } = useI18n();
  const nav = useNavigate();
  const airports = useAirports();
  const cities = useHotelCities();
  const [tab, setTab] = useState(tabProp ?? 'flights');
  const today = todayStr();

  const [round, setRound] = useState(flight ? !!flight.returnDate : false);
  const [f, setF] = useState({
    from: flight?.from ?? 'BGW', to: flight?.to ?? '', date: flight?.date ?? addDays(today, 14), ret: flight?.returnDate ?? addDays(flight?.date ?? today, flight?.date ? 7 : 21),
    adults: flight?.adults ?? 1, children: flight?.children ?? 0, infants: flight?.infants ?? 0,
  });
  const [h, setH] = useState({ cityId: hotel?.cityId ?? '', checkIn: hotel?.checkIn ?? addDays(today, 14), checkOut: hotel?.checkOut ?? addDays(today, 17), rooms: hotel?.rooms ?? 1, guests: hotel?.guests ?? 2 });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [paxOpen, setPaxOpen] = useState(false);
  const paxRef = useRef<HTMLDivElement>(null);
  useClickAway(paxRef, () => setPaxOpen(false), paxOpen);

  const airportOpts = useMemo(() => airportOptions(airports, lang), [airports, lang]);
  const cityOpts: Opt[] = cities.map((c) => ({
    value: c.id, label: lang === 'ar' ? c.ar : c.en, sub: lang === 'ar' ? c.countryAr : c.countryEn, search: `${c.en} ${c.ar} ${c.countryEn} ${c.countryAr}`.toLowerCase(),
  }));

  const paxTotal = f.adults + f.children + f.infants;

  const submitFlights = () => {
    const e: Record<string, string> = {};
    if (!f.to) e.to = tr('اختر وجهة السفر', 'Choose a destination');
    else if (f.to === f.from) e.to = tr('الوجهة يجب أن تختلف عن المغادرة', 'Destination must differ from origin');
    if (f.date < today) e.date = tr('التاريخ في الماضي', 'Date is in the past');
    if (round && f.ret < f.date) e.ret = tr('العودة قبل المغادرة', 'Return is before departure');
    setErrs(e);
    if (Object.keys(e).length) return;
    nav(`${base ?? ''}/flights?${qs({ from: f.from, to: f.to, date: f.date, ret: round ? f.ret : undefined, adults: f.adults, children: f.children, infants: f.infants })}`);
  };
  const submitHotels = () => {
    const e: Record<string, string> = {};
    if (!h.cityId) e.city = tr('اختر المدينة', 'Choose a city');
    if (h.checkIn < today) e.checkIn = tr('التاريخ في الماضي', 'Date is in the past');
    if (h.checkOut <= h.checkIn) e.checkOut = tr('المغادرة يجب أن تكون بعد الوصول', 'Check-out must be after check-in');
    setErrs(e);
    if (Object.keys(e).length) return;
    nav(`${base ?? ''}/hotels?${qs({ city: h.cityId, in: h.checkIn, out: h.checkOut, rooms: h.rooms, guests: h.guests })}`);
  };

  return (
    <div className={`searchbox${compact ? ' compact' : ''}`} id="search">
      {!hideTabs && (
        <div className="tabs" role="tablist" data-tab={tab}>
          <button role="tab" aria-selected={tab === 'flights'} onClick={() => { setTab('flights'); setErrs({}); }}><Plane size={18} />{tr('طيران', 'Flights')}</button>
          <button role="tab" aria-selected={tab === 'hotels'} onClick={() => { setTab('hotels'); setErrs({}); }}><BedDouble size={18} />{tr('فنادق', 'Hotels')}</button>
          <span className="tab-ink" aria-hidden="true" />
        </div>
      )}

      {tab === 'flights' ? (
        <form onSubmit={(e) => { e.preventDefault(); submitFlights(); }} noValidate>
          <div className="trip-type" role="radiogroup" aria-label={tr('نوع الرحلة', 'Trip type')}>
            <label><input type="radio" name="tt" checked={!round} onChange={() => setRound(false)} />{tr('ذهاب فقط', 'One way')}</label>
            <label><input type="radio" name="tt" checked={round} onChange={() => setRound(true)} />{tr('ذهاب وعودة', 'Round trip')}</label>
          </div>
          <div className="sb-grid flights">
            <div className="from-to">
              <Combo label={tr('من', 'From')} value={f.from} onChange={(v) => setF({ ...f, from: v })} options={airportOpts} placeholder={tr('مدينة أو مطار', 'City or airport')} icon={<PlaneTakeoff size={18} />} />
              <button type="button" className="swap" onClick={() => f.to && setF({ ...f, from: f.to, to: f.from })} aria-label={tr('تبديل', 'Swap')}><ArrowLeftRight size={16} /></button>
              <Combo label={tr('إلى', 'To')} value={f.to} onChange={(v) => setF({ ...f, to: v })} options={airportOpts} placeholder={tr('إلى أين؟', 'Where to?')} icon={<MapPin size={18} />} error={errs.to} />
            </div>
            <DateField label={tr('المغادرة', 'Depart')} value={f.date} min={today} error={errs.date}
              onChange={(v) => setF({ ...f, date: v, ret: f.ret < v ? addDays(v, 7) : f.ret })} />
            <DateField label={tr('العودة', 'Return')} value={round ? f.ret : ''} min={f.date} disabled={!round} error={errs.ret}
              placeholder={tr('اختر تاريخ العودة', 'Choose return date')} onChange={(v) => setF({ ...f, ret: v })} />
            <div className="field" ref={paxRef}>
              <span className="lbl" id="paxl">{tr('المسافرون', 'Travelers')}</span>
              <button type="button" className="input pax-btn" aria-haspopup="dialog" aria-expanded={paxOpen} aria-labelledby="paxl" onClick={() => setPaxOpen(!paxOpen)}>
                <Users size={18} /><span>{paxTotal} {paxTotal === 1 ? tr('مسافر', 'traveler') : tr('مسافرين', 'travelers')}، {tr('اقتصادية', 'Economy')}</span>
              </button>
              {paxOpen && (
                <div className="pop pax-pop" role="dialog" aria-label={tr('المسافرون والدرجة', 'Travelers and cabin')}>
                  <Counter label={tr('بالغون', 'Adults')} sub={tr('12 سنة فأكثر', '12+')} value={f.adults} min={1} max={Math.max(1, 9 - f.children)} onChange={(n) => setF({ ...f, adults: n, infants: Math.min(f.infants, n) })} />
                  <Counter label={tr('أطفال', 'Children')} sub={tr('2 إلى 11 سنة', '2 to 11')} value={f.children} min={0} max={9 - f.adults} onChange={(n) => setF({ ...f, children: n })} />
                  <Counter label={tr('رضّع', 'Infants')} sub={tr('أقل من سنتين', 'Under 2')} value={f.infants} min={0} max={f.adults} onChange={(n) => setF({ ...f, infants: n })} />
                  <p className="muted small" style={{ margin: '.25rem 0 .5rem' }}>{tr('الأسعار للدرجة الاقتصادية. الرضّع: يؤكَّد سعرهم من فريقنا.', 'Fares are for Economy. Infant fares are confirmed by our team.')}</p>
                  <button type="button" className="btn btn-primary btn-sm btn-block" onClick={() => setPaxOpen(false)}>{tr('تم', 'Done')}</button>
                </div>
              )}
            </div>
            <button className="btn btn-primary go" type="submit"><Search size={18} />{tr('بحث', 'Search')}</button>
          </div>
        </form>
      ) : (
        <form onSubmit={(e) => { e.preventDefault(); submitHotels(); }} noValidate>
          <div className="sb-grid hotels">
            <Combo label={tr('الوجهة', 'Destination')} value={h.cityId} onChange={(v) => setH({ ...h, cityId: v })} options={cityOpts} placeholder={tr('مدينة أو منطقة', 'City or area')} icon={<MapPin size={18} />} error={errs.city} />
            <DateField label={tr('الوصول', 'Check-in')} value={h.checkIn} min={today} error={errs.checkIn}
              onChange={(v) => setH({ ...h, checkIn: v, checkOut: h.checkOut <= v ? addDays(v, 3) : h.checkOut })} />
            <DateField label={tr('المغادرة', 'Check-out')} value={h.checkOut} min={addDays(h.checkIn, 1)} error={errs.checkOut}
              onChange={(v) => setH({ ...h, checkOut: v })} />
            <div className="field" ref={paxRef}>
              <span className="lbl" id="gl">{tr('الغرف والضيوف', 'Rooms and guests')}</span>
              <button type="button" className="input pax-btn" aria-haspopup="dialog" aria-expanded={paxOpen} aria-labelledby="gl" onClick={() => setPaxOpen(!paxOpen)}>
                <Users size={18} /><span>{h.rooms} {tr('غرفة', 'room')}، {h.guests} {tr('ضيف', 'guests')}</span>
              </button>
              {paxOpen && (
                <div className="pop pax-pop" role="dialog">
                  <Counter label={tr('الغرف', 'Rooms')} value={h.rooms} min={1} max={8} onChange={(n) => setH({ ...h, rooms: n, guests: Math.max(h.guests, n) })} />
                  <Counter label={tr('الضيوف', 'Guests')} value={h.guests} min={h.rooms} max={30} onChange={(n) => setH({ ...h, guests: n })} />
                  <button type="button" className="btn btn-primary btn-sm btn-block" onClick={() => setPaxOpen(false)}>{tr('تم', 'Done')}</button>
                </div>
              )}
            </div>
            <button className="btn btn-primary go" type="submit"><Search size={18} />{tr('بحث', 'Search')}</button>
          </div>
        </form>
      )}
    </div>
  );
}
