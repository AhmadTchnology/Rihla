import { Link } from 'react-router-dom';
import { Clock } from 'lucide-react';
import { useI18n } from '../lib/i18n';

export default function HotelDetail() {
  const { tr } = useI18n();
  return (
    <div className="page">
      <div className="container" style={{ maxWidth: 680, paddingBlock: '4rem' }}>
        <div className="empty panel">
          <Clock size={40} />
          <h1>{tr('حجوزات الفنادق قادمة قريباً', 'Hotel bookings are coming soon')}</h1>
          <p className="muted">{tr('نعمل على توفير أفضل أسعار الفنادق في أهم الوجهات. حالياً يمكنك حجز الطيران فقط.', 'We are working on bringing you the best hotel rates in top destinations. For now, flight booking is available.')}</p>
          <Link to="/flights" className="btn btn-primary" style={{ marginTop: '1rem' }}>{tr('ابحث عن رحلة', 'Search flights')}</Link>
        </div>
      </div>
    </div>
  );
}
