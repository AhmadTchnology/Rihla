import { useState, type FormEvent } from 'react';
import { CheckCircle2, Clock } from 'lucide-react';
import { api, useAsync } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useToast, Modal } from '../components/ui';

type Kind = 'groups' | 'visa' | 'insurance' | 'esim';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Item = Record<string, any>;

export default function Service({ kind }: { kind: Kind }) {
  const { tr, pick, money, lang, err } = useI18n();
  const { toast } = useToast();
  const { data } = useAsync(() => api.get<Item[]>(`/services/${kind}`), [kind]);
  const [sel, setSel] = useState<Item | null>(null);
  const [f, setF] = useState({ name: '', phone: '', details: '' });
  const [busy, setBusy] = useState(false);

  const titles = {
    groups: [tr('المجاميع السياحية', 'Group tours'), tr('برامج جاهزة بسعر الفرد تشمل الطيران والإقامة.', 'Ready programs priced per person, flights and stay included.')],
    visa: [tr('خدمة التأشيرات', 'Visa service'), tr('نجهّز الملف ونتابع الطلب. المدة المذكورة تقديرية.', 'We prepare the file and follow the application. Processing times are estimates.')],
    insurance: [tr('تأمين السفر', 'Travel insurance'), tr('اختر الخطة التي تناسب وجهتك.', 'Pick the plan that fits your destination.')],
    esim: [tr('شريحة eSIM', 'eSIM'), tr('تفعّلها بمسح رمز QR، بدون شريحة فعلية.', 'Activate by scanning a QR code, no physical SIM.')],
  }[kind];

  const send = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true);
    try {
      await api.post('/requests', { service: kind, name: f.name, phone: f.phone, details: `${sel ? `${pick(sel, 'title') || pick(sel, 'country') || pick(sel, 'name') || pick(sel, 'region')} (${sel.id})` : ''} ${f.details}`.trim() });
      toast(tr('وصلنا طلبك وسنتواصل معك قريباً', 'Request received. We will contact you soon.'));
      setSel(null); setF({ name: '', phone: '', details: '' });
    } catch (x) { toast(err(x), true); }
    setBusy(false);
  };

  const name = (i: Item) => pick(i, 'title') || pick(i, 'country') || pick(i, 'name') || pick(i, 'region');
  const price = (i: Item) => (i.price ?? i.priceFrom) as number;
  const items = data ?? [];
  return (
    <div className="page">
      <div className="page-head"><div className="container"><h1>{titles[0]}</h1><p>{titles[1]}</p></div></div>
      <div className="container" style={{ paddingBlock: '2rem' }}>
        {items.length === 0 && (
          <div className="empty panel" style={{ marginBottom: '2rem' }}>
            <Clock size={28} />
            <h3>{tr('التفاصيل والأسعار قادمة قريباً', 'Details and prices are coming soon')}</h3>
            <p className="muted">{tr('أرسل طلبك الآن وسنتواصل معك بالتفاصيل والأسعار مباشرة.', 'Send your request now and we will contact you directly with details and prices.')}</p>
            <form className="stack" onSubmit={send} style={{ width: '100%', maxWidth: 420, textAlign: 'start' }}>
              <div className="field"><label htmlFor="in">{tr('الاسم', 'Name')}</label><input id="in" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
              <div className="field"><label htmlFor="ip">{tr('رقم الهاتف / واتساب', 'Phone / WhatsApp')}</label><input id="ip" dir="ltr" type="tel" required value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
              <div className="field"><label htmlFor="id">{tr('ملاحظات (عدد الأشخاص، التاريخ…)', 'Notes (people, dates…)')}</label><textarea id="id" value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} /></div>
              <button className="btn btn-primary" disabled={busy}>{tr('إرسال الطلب', 'Send request')}</button>
            </form>
          </div>
        )}
        <div className="svc-grid">
          {items.map((i) => (
            <article className="panel panel-pad stack svc-card" key={i.id}>
              <h3>{name(i)}</h3>
              {kind === 'groups' && <><p className="muted small">{i.days} {tr('أيام', 'days')}</p><ul className="checks">{(lang === 'ar' ? i.includesAr : i.includesEn).map((x: string) => <li key={x}><CheckCircle2 size={16} />{x}</li>)}</ul></>}
              {kind === 'visa' && <p className="muted small">{pick(i, 'type')} · {i.days} {tr('أيام عمل', 'working days')}</p>}
              {kind === 'insurance' && <><p className="muted small">{tr('تغطية حتى', 'Coverage up to')} <span className="num">{money(i.coverage)}</span></p><ul className="checks">{(lang === 'ar' ? i.featuresAr : i.featuresEn).map((x: string) => <li key={x}><CheckCircle2 size={16} />{x}</li>)}</ul></>}
              {kind === 'esim' && <p className="muted small"><span className="num">{i.gb}</span> GB · <span className="num">{i.days}</span> {tr('يوماً', 'days')}</p>}
              <div className="row between" style={{ marginTop: 'auto' }}>
                <span>{kind === 'groups' || kind === 'insurance' ? tr('من', 'from') : ''} <b className="num" style={{ fontSize: '1.3rem' }}>{money(price(i))}</b>{kind === 'insurance' && <small className="muted"> / {pick(i, 'per')}</small>}{kind === 'groups' && <small className="muted"> / {tr('للفرد', 'person')}</small>}</span>
                <button className="btn btn-primary btn-sm" onClick={() => setSel(i)}>{tr('اطلب الآن', 'Request')}</button>
              </div>
            </article>
          ))}
        </div>
      </div>
      {sel && (
        <Modal title={name(sel)} onClose={() => setSel(null)}>
          <form className="stack" onSubmit={send}>
            <div className="field"><label htmlFor="sn">{tr('الاسم', 'Name')}</label><input id="sn" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
            <div className="field"><label htmlFor="sp">{tr('رقم الهاتف / واتساب', 'Phone / WhatsApp')}</label><input id="sp" dir="ltr" type="tel" required value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
            <div className="field"><label htmlFor="sd">{tr('ملاحظات (عدد الأشخاص، التاريخ…)', 'Notes (people, dates…)')}</label><textarea id="sd" value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} /></div>
            <button className="btn btn-primary" disabled={busy}>{tr('إرسال الطلب', 'Send request')}</button>
          </form>
        </Modal>
      )}
    </div>
  );
}
