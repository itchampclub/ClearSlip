import { useEffect, useState } from 'react';
import type { ExpenseClaim } from '../types';
import { apiRequest } from '../lib/api';
import { formatThaiDate, formatTHB } from '../lib/format';
import { ExpenseTypeTag, StatusBadge } from '../components/StatusBadge';
import { IconCheckShield, IconPaperclip } from '../components/Icons';

interface Props {
  refreshKey: number;
  onOpenClaim: (id: string) => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

export function ApprovalsPage({ refreshKey, onOpenClaim, onToast }: Props) {
  const [filter, setFilter] = useState<'pending_approval' | 'all'>('pending_approval');
  const [claims, setClaims] = useState<ExpenseClaim[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const qs = new URLSearchParams({ scope: 'team' });
    if (filter !== 'all') qs.set('status', filter);

    apiRequest<{ claims: ExpenseClaim[] }>(`/api/claims?${qs.toString()}`)
      .then((res) => {
        if (!cancelled) setClaims(res.claims);
      })
      .catch((err) => {
        if (!cancelled) onToast(err.message || 'โหลดรายการอนุมัติไม่สำเร็จ', 'error');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [filter, refreshKey]);

  const totalPending = claims.reduce((sum, c) => sum + Number(c.total_amount || 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div
        className="card card-pad"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          flexWrap: 'wrap',
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: '17px', fontWeight: 700 }}>คิวอนุมัติรายการเบิกของทีม</h1>
          <div style={{ fontSize: '13px', color: 'var(--ink-muted)', marginTop: 2 }}>
            คลิกที่รายการเพื่อตรวจใบเสร็จและกดอนุมัติหรือขอข้อมูลเพิ่มเติม
          </div>
        </div>

        <div style={{ display: 'flex', gap: '6px' }}>
          <button
            type="button"
            className={`btn btn-sm ${filter === 'pending_approval' ? 'btn-primary' : ''}`}
            onClick={() => setFilter('pending_approval')}
          >
            รออนุมัติ
          </button>
          <button
            type="button"
            className={`btn btn-sm ${filter === 'all' ? 'btn-primary' : ''}`}
            onClick={() => setFilter('all')}
          >
            ประวัติทีมทั้งหมด
          </button>
        </div>
      </div>

      <div style={{ fontSize: '13px', color: 'var(--ink-secondary)', display: 'flex', justifyContent: 'space-between' }}>
        <span>แสดง {claims.length} รายการ</span>
        <span>
          ยอดรวม: <strong className="mono" style={{ color: 'var(--ink)' }}>{formatTHB(totalPending)} บาท</strong>
        </span>
      </div>

      {loading ? (
        <div className="card card-pad" style={{ textAlign: 'center', color: 'var(--ink-muted)', padding: '36px' }}>
          กำลังโหลดคิวอนุมัติ...
        </div>
      ) : claims.length === 0 ? (
        <div
          className="card card-pad"
          style={{
            textAlign: 'center',
            color: 'var(--ink-muted)',
            padding: '44px 20px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <IconCheckShield size={28} />
          <div style={{ fontWeight: 600, color: 'var(--ink)' }}>ไม่มีรายการค้างอนุมัติ</div>
          <div style={{ fontSize: '13px' }}>คุณได้พิจารณาใบเบิกของทีมครบทุกรายการแล้ว</div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {claims.map((c) => (
            <button
              key={c.id}
              type="button"
              className="card card-pad"
              onClick={() => onOpenClaim(c.id)}
              style={{
                width: '100%',
                textAlign: 'left',
                cursor: 'pointer',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '14px',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ minWidth: 0, flex: '1 1 260px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span className="mono" style={{ fontSize: '12px', fontWeight: 600, color: 'var(--ink-muted)' }}>
                    {c.claim_no}
                  </span>
                  <StatusBadge status={c.status} />
                  <ExpenseTypeTag type={c.expense_type} />
                </div>
                <div style={{ fontWeight: 600, fontSize: '15px', margin: '6px 0 3px' }}>{c.title}</div>
                <div style={{ fontSize: '12.5px', color: 'var(--ink-secondary)' }}>
                  ผู้เบิก: {c.employee_name} ({c.employee_department}) · วันที่ {formatThaiDate(c.incurred_date)} ·{' '}
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                    <IconPaperclip size={12} /> {c.receipt_count ?? 0} ไฟล์
                  </span>
                </div>
              </div>

              <div style={{ textAlign: 'right' }}>
                <div className="mono" style={{ fontSize: '18px', fontWeight: 700 }}>
                  {formatTHB(c.total_amount)}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--accent)', fontWeight: 600, marginTop: 2 }}>
                  ตรวจสอบและพิจารณา →
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
