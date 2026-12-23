import { Link } from 'react-router-dom';
import { Logo } from './Logo';
import { useI18n } from '../lib/i18n';

export function Footer() {
  const { tr } = useI18n();
  const col = (title: string, items: [string, string][]) => (
    <div>
      <h4>{title}</h4>
      <ul>{items.map(([to, label]) => <li key={to}><Link to={to}>{label}</Link></li>)}</ul>
    </div>
  );
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <div>
            <Logo variant="white" height={52} />
            <p className="about">{tr('حجز الطيران والفنادق للمسافرين من العراق، بالعربية وبأسعار تُعرض شاملة الضرائب.', 'Flights and hotels for travelers from Iraq, in Arabic, with prices shown including taxes.')}</p>
            <div className="pay-row" aria-label={tr('طرق الدفع', 'Payment methods')}>
              {['ZainCash', 'Qi Card', 'FastPay', 'Visa', 'Mastercard'].map((p) => <span className="pay-chip" key={p}>{p}</span>)}
            </div>
          </div>
          {col(tr('الخدمات', 'Services'), [['/flights', tr('الطيران', 'Flights')], ['/hotels', tr('الفنادق', 'Hotels')], ['/groups', tr('المجاميع السياحية', 'Group tours')], ['/visa', tr('التأشيرات', 'Visas')], ['/insurance', tr('تأمين السفر', 'Travel insurance')], ['/esim', 'eSIM']])}
          {col(tr('الشركة', 'Company'), [['/about', tr('من نحن', 'About us')], ['/agency/register', tr('سجّل شركتك', 'Register your company')], ['/contact', tr('تواصل معنا', 'Contact us')]])}
          {col(tr('الدعم', 'Support'), [['/faq', tr('الأسئلة الشائعة', 'FAQ')], ['/account/bookings', tr('تتبّع الحجز', 'Track a booking')], ['/legal/refund', tr('سياسة الاسترداد', 'Refund policy')], ['/legal/privacy', tr('الخصوصية', 'Privacy')], ['/legal/terms', tr('شروط الخدمة', 'Terms of service')]])}
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} {tr('رحلة. جميع الحقوق محفوظة.', 'Rihla. All rights reserved.')}</span>
          <span>{tr('رحلة — حجوزات طيران وفنادق من العراق.', 'Rihla — flights and hotels from Iraq.')}</span>
        </div>
      </div>
    </footer>
  );
}
