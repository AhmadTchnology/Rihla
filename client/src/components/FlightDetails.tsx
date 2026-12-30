import { useI18n, time, dur } from '../lib/i18n';
import type { Segment } from '../lib/types';

const minutes = (a: string | null, b: string | null) => (a && b ? Math.round((Date.parse(b) - Date.parse(a)) / 60000) : 0);

/** Every flight of an itinerary with airports, layovers, baggage and aircraft. */
export function FlightDetails({ segments, seatsLeft }: { segments?: Segment[]; seatsLeft?: number | null }) {
  const { tr, lang, date } = useI18n();
  if (!segments?.length) return null;
  return (
    <details className="small">
      <summary>{tr('تفاصيل الرحلة والأمتعة', 'Flight and baggage details')}</summary>
      <div className="stack" style={{ gap: '.5rem', marginTop: '.5rem' }}>
        {segments.map((s, i) => (
          <div key={i}>
            {i > 0 && <div className="stop">{tr('توقف في', 'Layover in')} {s.from} {dur(minutes(segments[i - 1].arriveAt, s.departAt), lang) && `· ${dur(minutes(segments[i - 1].arriveAt, s.departAt), lang)}`}</div>}
            <b className="ltr">{s.from} {time(s.departAt)} → {s.to} {time(s.arriveAt)}</b>
            <div className="muted">
              {[s.departAt && date(s.departAt.slice(0, 10), 'day'), s.airline, s.flightNumber, dur(s.durationMinutes, lang)].filter(Boolean).join(' · ')}
            </div>
            <div className="muted">
              {[s.fromName && s.toName ? `${s.fromName} – ${s.toName}` : null, s.cabin, s.fareClass && `${tr('الفئة', 'Class')} ${s.fareClass}`, s.aircraft].filter(Boolean).join(' · ')}
            </div>
            <div>{tr('الأمتعة', 'Baggage')}: {s.baggage ?? tr('غير محددة من شركة الطيران', 'not stated by the airline')}</div>
          </div>
        ))}
        {seatsLeft != null && seatsLeft <= 9 && <div className="stop">{tr(`${seatsLeft} مقاعد متبقية`, `${seatsLeft} seats left`)}</div>}
      </div>
    </details>
  );
}
