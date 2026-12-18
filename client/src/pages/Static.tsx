import { useState, type FormEvent } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ChevronDown, Mail, MapPin, Phone } from 'lucide-react';
import { api } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { useToast } from '../components/ui';

const Head = ({ t, s }: { t: string; s?: string }) => (<div className="page-head"><div className="container"><h1>{t}</h1>{s && <p>{s}</p>}</div></div>);

export function About() {
  const { tr } = useI18n();
  return (
    <div className="page"><Head t={tr('من نحن', 'About us')} s={tr('منصة حجز عراقية بواجهة عربية.', 'An Iraqi booking platform with an Arabic-first interface.')} />
      <div className="container prose">
        <p>{tr('رحلة تساعد المسافرين من العراق على حجز الطيران والفنادق بأسعار واضحة، مع دفع بوسائل محلية ودعم بالعربية.', 'Rihla helps travelers from Iraq book flights and hotels at clear prices, paying with local methods and getting support in Arabic.')}</p>
        <p>{tr('ونوفّر للوكالات حسابات خاصة بأسعار مخفّضة ومحفظة مشتركة وأدوات لحجز المجاميع.', 'We give agencies their own accounts with lower rates, a shared wallet, and tools for group bookings.')}</p>
        <p className="muted small">{tr('هذا نص تجريبي. استبدله بقصة شركتك وبياناتها الرسمية.', 'Placeholder text. Replace with your company story and legal details.')}</p>
      </div></div>
  );
}

export function Contact() {
  const { tr, err } = useI18n();
  const { toast } = useToast();
  const [f, setF] = useState({ name: '', phone: '', details: '' });
  const send = async (e: FormEvent) => {
    e.preventDefault();
    try { await api.post('/requests', { service: 'contact', ...f }); toast(tr('وصلتنا رسالتك', 'Message sent')); setF({ name: '', phone: '', details: '' }); } catch (x) { toast(err(x), true); }
  };
  return (
    <div className="page"><Head t={tr('تواصل معنا', 'Contact us')} />
      <div className="container contact-grid">
        <ul className="stack panel panel-pad" style={{ alignSelf: 'start' }}>
          <li className="row"><Phone size={18} /><span className="ltr">+964 770 000 0000</span></li>
          <li className="row"><Mail size={18} /><span className="ltr">support@rihla.example</span></li>
          <li className="row"><MapPin size={18} />{tr('بغداد، العراق', 'Baghdad, Iraq')}</li>
        </ul>
        <form className="panel panel-pad stack" onSubmit={send}>
          <div className="field"><label htmlFor="cn">{tr('الاسم', 'Name')}</label><input id="cn" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          <div className="field"><label htmlFor="cp">{tr('الهاتف', 'Phone')}</label><input id="cp" dir="ltr" required value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></div>
          <div className="field"><label htmlFor="cm">{tr('رسالتك', 'Message')}</label><textarea id="cm" required value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} /></div>
          <button className="btn btn-primary">{tr('إرسال', 'Send')}</button>
        </form>
      </div></div>
  );
}

export function Faq() {
  const { tr } = useI18n();
  const [open, setOpen] = useState(0);
  const items = [
    [tr('هل السعر المعروض نهائي؟', 'Is the displayed price final?'), tr('نعم، يشمل الضرائب والرسوم. لا نضيف رسوماً عند الدفع.', 'Yes. It includes taxes and fees, and nothing is added at payment.')],
    [tr('كيف أدفع؟', 'How do I pay?'), tr('بزين كاش أو كي كارد أو فاست باي أو بطاقة، أو في المكتب.', 'With ZainCash, Qi Card, FastPay, a card, or at the office.')],
    [tr('هل أستطيع إلغاء الحجز؟', 'Can I cancel a booking?'), tr('يعتمد على شروط الأجرة. تظهر الشروط في صفحة الحجز.', 'It depends on the fare rules, shown on the booking page.')],
    [tr('كيف تسجّل الوكالة؟', 'How does an agency register?'), tr('اضغط «سجّل شركتك»، وبعد المراجعة تُفعَّل لوحة الوكالة بأسعارها الخاصة.', 'Use "Register your company". After review your agency dashboard is activated with its own rates.')],
  ];
  return (
    <div className="page"><Head t={tr('الأسئلة الشائعة', 'Frequently asked questions')} />
      <div className="container" style={{ maxWidth: 780, paddingBlock: '2rem' }}>
        {items.map(([q, a], i) => (
          <div className="panel faq" key={i} style={{ marginBottom: '.6rem' }}>
            <button aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}><span>{q}</span><ChevronDown size={18} /></button>
            {open === i && <p className="muted">{a}</p>}
          </div>
        ))}
      </div></div>
  );
}

export function Legal() {
  const { doc } = useParams();
  const { tr } = useI18n();
  const titles: Record<string, string> = { privacy: tr('سياسة الخصوصية', 'Privacy policy'), terms: tr('شروط الخدمة', 'Terms of service'), refund: tr('سياسة الاسترداد', 'Refund policy') };
  return (
    <div className="page"><Head t={titles[doc ?? ''] ?? tr('وثيقة قانونية', 'Legal')} />
      <div className="container prose">
        <p className="alert alert-warn">{tr('نص مؤقت. اعتمد صياغة قانونية من مستشارك قبل الإطلاق.', 'Placeholder. Get this wording reviewed by your legal advisor before launch.')}</p>
        <p><Link className="link-more" to="/">{tr('العودة للرئيسية', 'Back to home')}</Link></p>
      </div></div>
  );
}

export function NotFound() {
  const { tr } = useI18n();
  return <div className="page"><div className="container empty"><h1>404</h1><p>{tr('هذه الصفحة غير موجودة.', 'This page does not exist.')}</p><Link to="/" className="btn btn-primary" style={{ marginTop: '1rem' }}>{tr('الرئيسية', 'Home')}</Link></div></div>;
}
