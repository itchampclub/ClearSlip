import { useEffect, useState } from 'react';
import type { ClaimStatus, ExpenseClaim, ExpenseType } from '../types';
import { apiRequest } from '../lib/api';
import { EXPENSE_TYPE_LABELS, formatThaiDate, formatTHB, STATUS_LABELS } from '../lib/format';
import { ExpenseTypeTag, StatusBadge } from '../components/StatusBadge';
import { IconDownload, IconPaperclip, IconPlus, IconSearch } from '../components/Icons';

interface Props {
  refreshKey: number;
  onOpenClaim: (id: string) => void;
  onNewClaim: () => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

export function ClaimsListPage({ refreshKey, onOpenClaim, onNewClaim, onToast }: Props) {
  const [claims, setClaims] = useState<ExpenseClaim[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const [status, setStatus] = useState<string>('all');
  const [type, setType] = useState<string>('all');
  const [q, setQ] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const params = new URLSearchParams();
    if (status !== 'all') params.set('status', status);
    if (type !== 'all') params.set('type', type);
    if (q.trim()) params.set('q', q.trim());
    if (dateFrom) params.set('date_from', dateFrom);
    if (dateTo) params.set('date_to', dateTo);

    apiRequest<{ claims: ExpenseClaim[] }>(`/api/claims?${params.toString()}`)
      .then((res) => {
        if (!cancelled) setClaims(res.claims);
      })
      .catch((err) => {
        if (!cancelled) onToast(err.message || 'โหลดรายการเบิกไม่สำเร็จ', 'error');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [status, type, q, dateFrom, dateTo, refreshKey]);

  const handleExport = async () => {
    setExporting(true);
    try {
      const params = new URLSearchParams();
      if (status !== 'all') params.set('status', status);
      if (type !== 'all') params.set('type', type);
      if (dateFrom) params.set('date_from', dateFrom);
      if (dateTo) params.set('date_to', dateTo);

      const data = await apiRequest<{
        claims: ExpenseClaim[];
        items: any[];
        exported_at: string;
        exported_by: string;
      }>(`/api/claims/export-data?${params.toString()}`);

      const { exportClaimsToExcel } = await import('../lib/excel');
      exportClaimsToExcel(data);
      onToast(`ส่งออกไฟล์ Excel (${data.claims.length} ใบเบิก) เรียบร้อยแล้ว`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ส่งออก Excel ไม่สำเร็จ', 'error');
    } finally {
      setExporting(false);
    }
  };

  const sumTotal = claims.reduce((acc, c) => acc + Number(c.total_amount || 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Action & Filter Bar */}
      <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: 380 }}>
            <IconSearch
              size={16}
              style={{
                position: 'absolute',
                left: 11,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--ink-muted)',
              }}
            />
            <input
              className="input"
              style={{ paddingLeft: 34 }}
              placeholder="ค้นหาเลขที่ใบเบิก หัวข้อ หรือชื่อพนักงาน..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button type="button" className="btn" onClick={handleExport} disabled={exporting}>
              <IconDownload size={15} />
              {exporting ? 'กำลังสร้าง Excel...' : 'ส่งออก Excel (.xlsx)'}
            </button>
            <button type="button" className="btn btn-primary" onClick={onNewClaim}>
              <IconPlus size={15} />
              สร้างใบเบิก
            </button>
          </div>
        </div>

        <div className="filter-grid">
          <select className="select" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="กรองตามสถานะ">
            <option value="all">ทุกสถานะ</option>
            {(Object.keys(STATUS_LABELS) as ClaimStatus[]).map((st) => (
              <option key={st} value={st}>
                {STATUS_LABELS[st]}
              </option>
            ))}
          </select>

          <select className="select" value={type} onChange={(e) => setType(e.target.value)} aria-label="กรองตามประเภท">
            <option value="all">ทุกประเภทค่าใช้จ่าย</option>
            {(Object.keys(EXPENSE_TYPE_LABELS) as ExpenseType[]).map((t) => (
              <option key={t} value={t}>
                {EXPENSE_TYPE_LABELS[t]}
              </option>
            ))}
          </select>

          <input
            type="date"
            className="input mono"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label="ตั้งแต่วันที่"
            title="ตั้งแต่วันที่"
          />

          <input
            type="date"
            className="input mono"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label="ถึงวันที่"
            title="ถึงวันที่"
          />
        </div>
      </div>

      {/* Summary Strip */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: '13px',
          color: 'var(--ink-secondary)',
          padding: '0 4px',
        }}
      >
        <span>พบทั้งหมด {claims.length} รายการ</span>
        <span>
          ยอดรวมตามตัวกรอง: <strong className="mono" style={{ color: 'var(--ink)' }}>{formatTHB(sumTotal)} บาท</strong>
        </span>
      </div>

      {/* Desktop Table */}
      <div className="card desktop-only">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>เลขที่ใบเบิก</th>
                <th>รายการ / ผู้เบิก</th>
                <th>ประเภท</th>
                <th>วันที่</th>
                <th>เอกสาร</th>
                <th style={{ textAlign: 'right' }}>ยอดเบิก (บาท)</th>
                <th>สถานะ</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '32px', color: 'var(--ink-muted)' }}>
                    กำลังโหลดรายการ...
                  </td>
                </tr>
              ) : claims.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '36px', color: 'var(--ink-muted)' }}>
                    ไม่พบใบเบิกค่าใช้จ่ายตามเงื่อนไขที่เลือก
                  </td>
                </tr>
              ) : (
                claims.map((c) => (
                  <tr key={c.id} className="clickable" onClick={() => onOpenClaim(c.id)}>
                    <td className="mono" style={{ fontWeight: 600, fontSize: '12.5px', whiteSpace: 'nowrap' }}>
                      {c.claim_no}
                    </td>
                    <td style={{ maxWidth: 340 }}>
                      <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {c.title}
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                        {c.employee_name} · {c.employee_department}
                      </div>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <ExpenseTypeTag type={c.expense_type} />
                    </td>
                    <td className="mono" style={{ fontSize: '12.5px', whiteSpace: 'nowrap', color: 'var(--ink-secondary)' }}>
                      {formatThaiDate(c.incurred_date)}
                    </td>
                    <td>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--ink-muted)', fontSize: '12.5px' }}>
                        <IconPaperclip size={13} />
                        <span className="mono">{c.receipt_count ?? 0}</span>
                      </span>
                    </td>
                    <td className="mono" style={{ textAlign: 'right', fontWeight: 600, whiteSpace: 'nowrap' }}>
                      {formatTHB(c.total_amount)}
                    </td>
                    <td>
                      <StatusBadge status={c.status} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Card List */}
      <div className="mobile-only" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {loading ? (
          <div className="card card-pad" style={{ textAlign: 'center', color: 'var(--ink-muted)' }}>
            กำลังโหลดรายการ...
          </div>
        ) : claims.length === 0 ? (
          <div className="card card-pad" style={{ textAlign: 'center', color: 'var(--ink-muted)' }}>
            ไม่พบใบเบิกค่าใช้จ่าย
          </div>
        ) : (
          claims.map((c) => (
            <button
              key={c.id}
              type="button"
              className="card card-pad"
              onClick={() => onOpenClaim(c.id)}
              style={{ textAlign: 'left', cursor: 'pointer', width: '100%' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span className="mono" style={{ fontSize: '12px', fontWeight: 600, color: 'var(--ink-muted)' }}>
                  {c.claim_no}
                </span>
                <StatusBadge status={c.status} />
              </div>
              <div style={{ fontWeight: 600, fontSize: '14.5px', margin: '6px 0 4px' }}>{c.title}</div>
              <div style={{ fontSize: '12px', color: 'var(--ink-secondary)', marginBottom: '10px' }}>
                {c.employee_name} · {formatThaiDate(c.incurred_date)}
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  borderTop: '1px solid var(--border)',
                  paddingTop: '8px',
                }}
              >
                <ExpenseTypeTag type={c.expense_type} />
                <span className="mono" style={{ fontWeight: 700, fontSize: '15px' }}>
                  {formatTHB(c.total_amount)} ฿
                </span>
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
