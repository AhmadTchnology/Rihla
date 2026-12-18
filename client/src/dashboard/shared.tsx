import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../lib/i18n';
import { StatusBadge } from '../pages/Account';
import type { Booking, WalletTx } from '../lib/types';

export const Stat = ({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: string; tone?: 'lime' }) => (
  <div className={`stat panel${tone ? ` stat-${tone}` : ''}`}>
    <span className="muted small">{label}</span><b className="num">{value}</b>{sub && <small className="muted">{sub}</small>}
  </div>
);

export const PageTitle = ({ title, action }: { title: string; action?: ReactNode }) => (
  <div className="dash-title"><h1>{title}</h1>{action}</div>
);

export function BookingsTable({ rows, showAgency }: { rows: Booking[]; showAgency?: boolean }) {
  const { tr, pick, money, date } = useI18n();
  if (!rows.length) return <div className="empty"><h3>{tr('لا توجد حجوزات', 'No bookings')}</h3></div>;
  return (
    <div className="tbl-wrap"><table className="tbl">
      <thead><tr><th>{tr('المرجع', 'Reference')}</th><th>{tr('الحجز', 'Booking')}</th><th>{tr('أُنشئ', 'Created')}</th><th>{tr('الإجمالي', 'Total')}</th>{showAgency && <th>{tr('الجهة', 'Channel')}</th>}<th>{tr('الحالة', 'Status')}</th></tr></thead>
      <tbody>{rows.map((b) => (
        <tr key={b.ref}>
          <td><Link className="link-more ltr" to={`/booking/${b.ref}`} onClick={() => sessionStorage.setItem('rihla.receipt', JSON.stringify(b))}>{b.ref}</Link></td>
          <td><b>{pick(b.summary, 'title')}</b><div className="muted small">{pick(b.summary, 'subtitle')}</div></td>
          <td className="small">{date(b.createdAt.slice(0, 10))}</td>
          <td className="num">{money(b.total)}{b.publicTotal > b.total && <div className="small muted"><s>{money(b.publicTotal)}</s></div>}</td>
          {showAgency && <td className="small">{b.agencyId ? tr('وكالة', 'Agency') : tr('مباشر', 'Direct')}</td>}
          <td><StatusBadge s={b.status} /></td>
        </tr>))}
      </tbody>
    </table></div>
  );
}

export function TxTable({ rows }: { rows: WalletTx[] }) {
  const { tr, money, date } = useI18n();
  const type = { topup: tr('شحن', 'Top-up'), booking: tr('حجز', 'Booking'), refund: tr('استرداد', 'Refund'), adjustment: tr('تعديل', 'Adjustment') };
  if (!rows.length) return <div className="empty"><h3>{tr('لا توجد حركات', 'No transactions')}</h3></div>;
  return (
    <div className="tbl-wrap"><table className="tbl">
      <thead><tr><th>{tr('التاريخ', 'Date')}</th><th>{tr('النوع', 'Type')}</th><th>{tr('ملاحظة', 'Note')}</th><th>{tr('بواسطة', 'By')}</th><th>{tr('المبلغ', 'Amount')}</th></tr></thead>
      <tbody>{rows.map((t) => (
        <tr key={t.id}><td className="small">{date(t.createdAt.slice(0, 10))}</td><td>{type[t.type]}</td><td className="small">{t.note}</td><td className="small">{t.by}</td>
          <td className="num" style={{ color: t.amount < 0 ? 'var(--danger)' : 'var(--ok)', fontWeight: 600 }}>{t.amount < 0 ? '−' : '+'}{money(Math.abs(t.amount))}</td></tr>
      ))}</tbody>
    </table></div>
  );
}
