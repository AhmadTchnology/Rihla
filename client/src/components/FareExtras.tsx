import { useState } from 'react';
import { api, useAsync } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { toLeg, type ServerOffer } from '../lib/flights';
import type { FareLeg } from '../lib/types';

interface Rule {
  title?: string; description?: string; origin?: string; destination?: string;
  penalties?: Array<{ passengerTypeCode: string; type: 'PERCENTAGE' | 'AMOUNT'; value: number; currency?: string }>;
}

function Rules({ id }: { id: string }) {
  const { tr, err } = useI18n();
  const { data, error } = useAsync(() => api.get<{ rules: Rule[] }>(`/flights/offers/${encodeURIComponent(id)}/rules`), [id]);
  if (error) return <div className="alert alert-err">{err(error)}</div>;
  if (!data) return <div className="skel" style={{ height: 32 }} />;
  if (!data.rules?.length) return <p className="muted">{tr('لم تنشر شركة الطيران شروط الإلغاء. اسألنا قبل الحجز.', 'The airline has not published cancellation rules. Ask us before booking.')}</p>;
  return (
    <div className="stack" style={{ gap: '.4rem' }}>
      {data.rules.map((r, i) => (
        <div key={i}>
          <b>{r.title ?? [r.origin, r.destination].filter(Boolean).join(' → ')}</b>
          {r.description && <div className="muted">{r.description}</div>}
          {r.penalties?.map((p, j) => (
            <div key={j}>{({ ADT: tr('بالغ', 'Adult'), CHD: tr('طفل', 'Child'), INF: tr('رضيع', 'Infant') } as Record<string, string>)[p.passengerTypeCode] ?? p.passengerTypeCode}: {tr('غرامة', 'penalty')} <span className="ltr">{p.type === 'PERCENTAGE' ? `${p.value}%` : `${p.value} ${p.currency ?? ''}`}</span></div>
          ))}
        </div>
      ))}
    </div>
  );
}

function Upgrades({ leg, onPick }: { leg: FareLeg; onPick: (l: FareLeg) => void }) {
  const { tr, err, money } = useI18n();
  const { data, error } = useAsync(() => api.get<{ offers: ServerOffer[] }>(`/flights/offers/${encodeURIComponent(leg.id)}/fares`), [leg.id]);
  if (error) return <div className="alert alert-err">{err(error)}</div>;
  if (!data) return <div className="skel" style={{ height: 32 }} />;
  if (!data.offers?.length) return <p className="muted">{tr('لا توجد فئات أسعار أخرى.', 'No other fare options.')}</p>;
  return (
    <div className="stack" style={{ gap: '.4rem' }}>
      {data.offers.map((o) => (
        <div className="row between" key={o.id}>
          <span>{o.fareName ?? tr('فئة أخرى', 'Another fare')}{o.baggage ? ` · ${o.baggage}` : ''}{o.refundable ? ` · ${tr('قابلة للاسترداد', 'refundable')}` : ''}</span>
          <span className="row" style={{ gap: '.5rem' }}><b className="num">{money(o.price)}</b>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => onPick(toLeg(o, leg.date))}>{tr('اختيار', 'Select')}</button></span>
        </div>
      ))}
    </div>
  );
}

/** Fare rules and fare upgrades, loaded only when opened. */
export function FareExtras({ leg, onPick }: { leg: FareLeg; onPick: (l: FareLeg) => void }) {
  const { tr } = useI18n();
  const [open, setOpen] = useState<'rules' | 'fares' | null>(null);
  if (!leg.hasFareOptions) return null;
  const toggle = (v: 'rules' | 'fares') => setOpen(open === v ? null : v);
  return (
    <div className="small stack" style={{ gap: '.4rem' }}>
      <div className="row wrap" style={{ gap: '.5rem' }}>
        <button type="button" className="btn btn-ghost btn-sm" aria-expanded={open === 'fares'} onClick={() => toggle('fares')}>{tr('خيارات السعر', 'Fare options')}</button>
        <button type="button" className="btn btn-ghost btn-sm" aria-expanded={open === 'rules'} onClick={() => toggle('rules')}>{tr('شروط الإلغاء', 'Cancellation rules')}</button>
      </div>
      {open === 'rules' && <Rules id={leg.id} />}
      {open === 'fares' && <Upgrades leg={leg} onPick={onPick} />}
    </div>
  );
}
