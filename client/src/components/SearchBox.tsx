import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeftRight, BedDouble, CalendarDays, MapPin, Minus, Plane, PlaneTakeoff, Plus, Search, Users } from 'lucide-react';
import { useI18n, todayStr, addDays } from '../lib/i18n';
import { qs } from '../lib/api';
import { useAirports, useHotelCities } from '../lib/meta';
import type { Cabin } from '../lib/types';
import { useClickAway } from './ui';

interface Opt { value: string; label: string; sub: string; search: string }

function Combo({ label, value, onChange, options, placeholder, icon, error }: {
  label: string; value: string; onChange: (v: string) => void; options: Opt[]; placeholder: string; icon: ReactNode; error?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const id = useRef(`cb${Math.random().toString(36).slice(2, 7)}`).current;
  const sel = options.find((o) => o.value === value);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (s ? options.filter((o) => o.search.includes(s)) : options).slice(0, 8);
  }, [q, options]);

  const pick = (o: Opt) => { onChange(o.value); setOpen(false); setQ(''); };
  return (
    <div className="field combo">
      <label htmlFor={id}>{label}</label>
      <div className="input-icon">
        {icon}
        <input
          id={id} role="combobox" aria-expanded={open} aria-controls={`${id}-l`} aria-autocomplete="list" autoComplete="off"
          placeholder={placeholder} value={open ? q : sel?.label ?? ''} aria-invalid={!!error}
          onFocus={(e) => { setOpen(true); setQ(''); setHi(0); e.currentTarget.select(); }}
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
        <ul className="pop combo-list" id={`${id}-l`} role="listbox">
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

export interface FlightInit { from?: string; to?: string; date?: string; returnDate?: string; adults?: number; children?: number; infants?: number; cabin?: Cabin }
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

  const [round, setRound] = useState(flight ? !!flight.returnDate || !flight.date : true);
  const [f, setF] = useState({
    from: flight?.from ?? 'BGW', to: flight?.to ?? '', date: flight?.date ?? addDays(today, 14), ret: flight?.returnDate ?? addDays(flight?.date ?? today, flight?.date ? 7 : 21),
    adults: flight?.adults ?? 1, children: flight?.children ?? 0, infants: flight?.infants ?? 0, cabin: (flight?.cabin ?? 'economy') as Cabin,
  });
  const [h, setH] = useState({ cityId: hotel?.cityId ?? '', checkIn: hotel?.checkIn ?? addDays(today, 14), checkOut: hotel?.checkOut ?? addDays(today, 17), rooms: hotel?.rooms ?? 1, guests: hotel?.guests ?? 2 });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [paxOpen, setPaxOpen] = useState(false);
  const paxRef = useRef<HTMLDivElement>(null);
  useClickAway(paxRef, () => setPaxOpen(false), paxOpen);

  const airportOpts: Opt[] = airports.map((a) => ({
    value: a.code, label: `${lang === 'ar' ? a.cityAr : a.cityEn} (${a.code})`, sub: `${a.nameEn}, ${lang === 'ar' ? a.countryAr : a.countryEn}`,
    search: `${a.code} ${a.cityEn} ${a.cityAr} ${a.countryEn} ${a.countryAr} ${a.nameEn}`.toLowerCase(),
  }));
  const cityOpts: Opt[] = cities.map((c) => ({
    value: c.id, label: lang === 'ar' ? c.ar : c.en, sub: lang === 'ar' ? c.countryAr : c.countryEn, search: `${c.en} ${c.ar} ${c.countryEn} ${c.countryAr}`.toLowerCase(),
  }));

  const paxTotal = f.adults + f.children + f.infants;
  const cabinName: Record<Cabin, string> = { economy: tr('اقتصادية', 'Economy'), premium: tr('اقتصادية مميزة', 'Premium economy'), business: tr('رجال الأعمال', 'Business') };

  const submitFlights = () => {
    const e: Record<string, string> = {};
    if (!f.to) e.to = tr('اختر وجهة السفر', 'Choose a destination');
    else if (f.to === f.from) e.to = tr('الوجهة يجب أن تختلف عن المغادرة', 'Destination must differ from origin');
    if (f.date < today) e.date = tr('التاريخ في الماضي', 'Date is in the past');
    if (round && f.ret < f.date) e.ret = tr('العودة قبل المغادرة', 'Return is before departure');
    setErrs(e);
    if (Object.keys(e).length) return;
    nav(`${base ?? ''}/flights?${qs({ from: f.from, to: f.to, date: f.date, ret: round ? f.ret : undefined, adults: f.adults, children: f.children, infants: f.infants, cabin: f.cabin })}`);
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
            <label><input type="radio" name="tt" checked={round} onChange={() => setRound(true)} />{tr('ذهاب وعودة', 'Round trip')}</label>
            <label><input type="radio" name="tt" checked={!round} onChange={() => setRound(false)} />{tr('ذهاب فقط', 'One way')}</label>
          </div>
          <div className="sb-grid flights">
            <div className="from-to">
              <Combo label={tr('من', 'From')} value={f.from} onChange={(v) => setF({ ...f, from: v })} options={airportOpts} placeholder={tr('مدينة أو مطار', 'City or airport')} icon={<PlaneTakeoff size={18} />} />
              <button type="button" className="swap" onClick={() => f.to && setF({ ...f, from: f.to, to: f.from })} aria-label={tr('تبديل', 'Swap')}><ArrowLeftRight size={16} /></button>
              <Combo label={tr('إلى', 'To')} value={f.to} onChange={(v) => setF({ ...f, to: v })} options={airportOpts} placeholder={tr('إلى أين؟', 'Where to?')} icon={<MapPin size={18} />} error={errs.to} />
            </div>
            <div className="field">
              <label htmlFor="dep">{tr('المغادرة', 'Depart')}</label>
              <div className="input-icon"><CalendarDays size={18} />
                <input id="dep" type="date" min={today} value={f.date} aria-invalid={!!errs.date}
                  onChange={(e) => setF({ ...f, date: e.target.value, ret: f.ret < e.target.value ? addDays(e.target.value, 7) : f.ret })} /></div>
              {errs.date && <span className="err">{errs.date}</span>}
            </div>
            <div className="field" style={{ opacity: round ? 1 : 0.45 }}>
              <label htmlFor="ret">{tr('العودة', 'Return')}</label>
              <div className="input-icon"><CalendarDays size={18} />
                <input id="ret" type="date" min={f.date} value={round ? f.ret : ''} disabled={!round} aria-invalid={!!errs.ret} onChange={(e) => setF({ ...f, ret: e.target.value })} /></div>
              {errs.ret && <span className="err">{errs.ret}</span>}
            </div>
            <div className="field" ref={paxRef}>
              <span className="lbl" id="paxl">{tr('المسافرون', 'Travelers')}</span>
              <button type="button" className="input pax-btn" aria-haspopup="dialog" aria-expanded={paxOpen} aria-labelledby="paxl" onClick={() => setPaxOpen(!paxOpen)}>
                <Users size={18} /><span>{paxTotal} {paxTotal === 1 ? tr('مسافر', 'traveler') : tr('مسافرين', 'travelers')}، {cabinName[f.cabin]}</span>
              </button>
              {paxOpen && (
                <div className="pop pax-pop" role="dialog" aria-label={tr('المسافرون والدرجة', 'Travelers and cabin')}>
                  <Counter label={tr('بالغون', 'Adults')} sub={tr('12 سنة فأكثر', '12+')} value={f.adults} min={1} max={9} onChange={(n) => setF({ ...f, adults: n, infants: Math.min(f.infants, n) })} />
                  <Counter label={tr('أطفال', 'Children')} sub={tr('2 إلى 11 سنة', '2 to 11')} value={f.children} min={0} max={8} onChange={(n) => setF({ ...f, children: n })} />
                  <Counter label={tr('رضّع', 'Infants')} sub={tr('أقل من سنتين', 'Under 2')} value={f.infants} min={0} max={f.adults} onChange={(n) => setF({ ...f, infants: n })} />
                  <div className="cabins" role="radiogroup" aria-label={tr('الدرجة', 'Cabin')}>
                    {(Object.keys(cabinName) as Cabin[]).map((c) => (
                      <label key={c} data-on={f.cabin === c}><input type="radio" name="cabin" checked={f.cabin === c} onChange={() => setF({ ...f, cabin: c })} />{cabinName[c]}</label>
                    ))}
                  </div>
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
            <div className="field">
              <label htmlFor="ci">{tr('الوصول', 'Check-in')}</label>
              <div className="input-icon"><CalendarDays size={18} />
                <input id="ci" type="date" min={today} value={h.checkIn} aria-invalid={!!errs.checkIn}
                  onChange={(e) => setH({ ...h, checkIn: e.target.value, checkOut: h.checkOut <= e.target.value ? addDays(e.target.value, 3) : h.checkOut })} /></div>
              {errs.checkIn && <span className="err">{errs.checkIn}</span>}
            </div>
            <div className="field">
              <label htmlFor="co">{tr('المغادرة', 'Check-out')}</label>
              <div className="input-icon"><CalendarDays size={18} />
                <input id="co" type="date" min={addDays(h.checkIn, 1)} value={h.checkOut} aria-invalid={!!errs.checkOut} onChange={(e) => setH({ ...h, checkOut: e.target.value })} /></div>
              {errs.checkOut && <span className="err">{errs.checkOut}</span>}
            </div>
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
