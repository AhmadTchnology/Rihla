import { Clock } from 'lucide-react';
import { useI18n } from '../lib/i18n';

export default function Hotels() {
  const { tr } = useI18n();
  return (
    <div className="page">
      <div className="search-band"><div className="container" /></div>
      <div className="container results">
        <div className="empty panel" style={{ paddingBlock: '4rem' }}>
          <Clock size={40} />
          <h1>{tr('حجوزات الفنادق قادمة قريباً', 'Hotel bookings are coming soon')}</h1>
          <p className="muted">{tr('نعمل على توفير أفضل أسعار الفنادق في أهم الوجهات. حالياً يمكنك حجز الطيران فقط.', 'We are working on bringing you the best hotel rates in top destinations. For now, flight booking is available.')}</p>
        </div>
      </div>
    </div>
  );
}
