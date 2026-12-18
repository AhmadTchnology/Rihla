import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { X, Star } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import type { Amenity } from '../lib/types';

export function useClickAway(ref: RefObject<HTMLElement | null>, fn: () => void, active = true) {
  useEffect(() => {
    if (!active) return;
    const h = (e: MouseEvent | TouchEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) fn(); };
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') fn(); };
    document.addEventListener('mousedown', h);
    document.addEventListener('touchstart', h);
    document.addEventListener('keydown', k);
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('touchstart', h); document.removeEventListener('keydown', k); };
  }, [ref, fn, active]);
}

export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const { tr } = useI18n();
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = prev; };
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label={tr('إغلاق', 'Close')}><X size={20} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

interface ToastCtx { toast: (msg: string, err?: boolean) => void }
const ToastContext = createContext<ToastCtx>({ toast: () => undefined });
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<{ id: number; msg: string; err: boolean }[]>([]);
  const n = useRef(0);
  const toast = useCallback((msg: string, err = false) => {
    const id = ++n.current;
    setItems((s) => [...s, { id, msg, err }]);
    setTimeout(() => setItems((s) => s.filter((x) => x.id !== id)), 3800);
  }, []);
  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => <div key={t.id} className={`toast${t.err ? ' err' : ''}`}>{t.msg}</div>)}
      </div>
    </ToastContext.Provider>
  );
}

export const TopBar = () => <div className="topbar" role="progressbar" aria-label="Loading" />;

export function Stars({ n }: { n: number }) {
  return (
    <span className="stars" aria-label={`${n} stars`}>
      {Array.from({ length: n }, (_, i) => <Star key={i} size={14} fill="currentColor" strokeWidth={0} />)}
    </span>
  );
}

export function HotelArt({ hue, name }: { hue: number; name: string }) {
  const id = `ha${hue}${name.length}`;
  return (
    <svg viewBox="0 0 400 260" preserveAspectRatio="xMidYMid slice" role="img" aria-label={name} className="hotel-art">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={`hsl(${hue} 42% 34%)`} /><stop offset="1" stopColor={`hsl(${hue + 24} 60% 72%)`} />
        </linearGradient>
        <pattern id={`${id}w`} width="22" height="26" patternUnits="userSpaceOnUse"><rect x="5" y="6" width="9" height="12" fill="#fff" opacity=".55" /></pattern>
      </defs>
      <rect width="400" height="260" fill={`url(#${id})`} />
      <g fill={`hsl(${hue} 38% 22%)`}>
        <rect x="70" y="90" width="110" height="170" /><rect x="190" y="50" width="130" height="210" /><rect x="320" y="120" width="60" height="140" />
      </g>
      <g fill={`url(#${id}w)`}><rect x="70" y="90" width="110" height="170" /><rect x="190" y="50" width="130" height="210" /><rect x="320" y="120" width="60" height="140" /></g>
    </svg>
  );
}

export const amenityLabel: Record<Amenity, [string, string]> = {
  wifi: ['واي فاي', 'Wi-Fi'], pool: ['مسبح', 'Pool'], breakfast: ['إفطار', 'Breakfast'], parking: ['موقف سيارات', 'Parking'],
  gym: ['نادٍ رياضي', 'Gym'], spa: ['سبا', 'Spa'], shuttle: ['نقل من المطار', 'Airport shuttle'], family: ['غرف عائلية', 'Family rooms'], restaurant: ['مطعم', 'Restaurant'],
};
