import { useEffect, useState } from 'react';
import type { ExpenseClaim } from '../types';
import { apiRequest } from '../lib/api';
import { formatThaiDate, formatTHB, PAYMENT_METHOD_LABELS } from '../lib/format';
import { ExpenseTypeTag, StatusBadge } from '../components/StatusBadge';
import { IconDownload, IconLedger } from '../components/Icons';

interface Props {
  refreshKey: number;
  onOpenClaim: (id: string) => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

export function AccountingPage({ refreshKey, onOpenClaim, onToast }: Props) {
  const [tab, setTab] = useState<'all' | 'approved' | 'pending_payment' | 'paid'>('all');
  const [claims, setClaims] = useState<ExpenseClaim[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const qs = new URLSearchParams({ scope: 'accounting' });
    if (tab !== 'all') qs.set('status', tab);

    apiRequest<{ claims: ExpenseClaim[] }>(`/api/claims?${qs.toString()}`)
      .then((res) => {
        if (!cancelled) setClaims(res.claims);
      })
      .catch((err) => {
        if (!cancelled) onToast(err.message || 'โหลดข้อมูลฝ่ายบัญชีไม่สำเร็จ', 'error');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [tab, refreshKey]);

  const handleExport = async () => {
    setExporting(true);
    try {
      const qs = new URLSearchParams();
      if (tab !== 'all') qs.set('status', tab);
      const data = await apiRequest<{
        claims: ExpenseClaim[];
        items: any[];
        exported_at: string;
        exported_by: string;
      }>(`/api/claims/export-data?${qs.toString()}`);
      const { exportClaimsToExcel } = await import('../lib/excel');
      exportClaimsToExcel(data);
      onToast(`ส่งออกรายงานบัญชี Excel (${data.claims.length} รายการ) สำเร็จ`, 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ส่งออก Excel ไม่สำเร็จ', 'error');
    } finally {
      setExporting(false);
    }
  };

  const approvedSum = claims
    .filter((c) => c.status === 'approved')
    .reduce((s, c) => s + Number(c.total_amount || 0), 0);
  const pendingPaySum = claims
    .filter((c) => c.status === 'pending_payment')
    .reduce((s, c) => s + Number(c.net_payable_amount || c.total_amount || 0), 0);
  const paidSum = claims
    .filter((c) => c.status === 'paid')
    .reduce((s, c) => s + Number(c.net_payable_amount || c.total_amount || 0), 0);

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
          <h1 style={{ margin: 0, fontSize: '17px', fontWeight: 700 }}>ฝ่ายบัญชีและการบันทึกจ่ายเงิน</h1>
          <div style={{ fontSize: '13px', color: 'var(--ink-muted)', marginTop: 2 }}>
            ตรวจสอบใบเสร็จ คำนวณหัก ณ ที่จ่าย ตั้งรอบโอน และส่งออกรายงาน Excel
          </div>
        </div>
        <button type="button" className="btn btn-primary" onClick={handleExport} disabled={exporting}>
          <IconDownload size={15} />
          {exporting ? 'กำลังสร้างไฟล์...' : 'ส่งออกรายงาน Excel (.xlsx)'}
        </button>
      </div>

      {/* Accounting Summary */}
      <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))' }}>
        <div className="kpi-card">
          <div className="kpi-label">อนุมัติแล้ว (รอตรวจเอกสาร)</div>
          <div className="kpi-value">{formatTHB(approvedSum)}</div>
          <div className="kpi-sub">บาท</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">รอจ่ายเงิน (สุทธิ)</div>
          <div className="kpi-value" style={{ color: 'var(--status-payout-ink)' }}>
            {formatTHB(pendingPaySum)}
          </div>
          <div className="kpi-sub">บาท</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">บันทึกจ่ายเงินแล้ว</div>
          <div className="kpi-value" style={{ color: 'var(--accent)' }}>
            {formatTHB(paidSum)}
          </div>
          <div className="kpi-sub">บาท</div>
        </div>
      </div>

      {/* Filter Tabs */}
      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
        {[
          { key: 'all', label: 'ทั้งหมดในระบบบัญชี' },
          { key: 'approved', label: 'อนุมัติแล้ว (รอตรวจ)' },
          { key: 'pending_payment', label: 'รอจ่าย' },
          { key: 'paid', label: 'จ่ายแล้ว' },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            className={`btn btn-sm ${tab === t.key ? 'btn-primary' : ''}`}
            onClick={() => setTab(t.key as typeof tab)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Ledger Table */}
      <div className="card">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>เลขที่ใบเบิก</th>
                <th>พนักงาน / บัญชีรับเงิน</th>
                <th>รายการ / ประเภท</th>
                <th style={{ textAlign: 'right' }}>ยอดสุทธิ (บาท)</th>
                <th>สถานะ</th>
                <th>การชำระเงิน</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '32px', color: 'var(--ink-muted)' }}>
                    กำลังโหลดข้อมูลบัญชี...
                  </td>
                </tr>
              ) : claims.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '36px', color: 'var(--ink-muted)' }}>
                    <IconLedger size={22} style={{ marginBottom: 6 }} />
                    <div>ไม่มีรายการในหมวดหมู่นี้</div>
                  </td>
                </tr>
              ) : (
                claims.map((c) => (
                  <tr key={c.id} className="clickable" onClick={() => onOpenClaim(c.id)}>
                    <td className="mono" style={{ fontWeight: 600, fontSize: '12.5px', whiteSpace: 'nowrap' }}>
                      {c.claim_no}
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{c.employee_name}</div>
                      <div className="mono" style={{ fontSize: '11.5px', color: 'var(--ink-muted)' }}>
                        {c.bank_name} · {c.bank_account_no || '-'}
                      </div>
                    </td>
                    <td style={{ maxWidth: 280 }}>
                      <div style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {c.title}
                      </div>
                      <ExpenseTypeTag type={c.expense_type} />
                    </td>
                    <td className="mono" style={{ textAlign: 'right', fontWeight: 700, whiteSpace: 'nowrap' }}>
                      {formatTHB(c.net_payable_amount || c.total_amount)}
                      {c.wht_amount > 0 && (
                        <div style={{ fontSize: '11px', color: 'var(--ink-muted)', fontWeight: 400 }}>
                          WHT -{formatTHB(c.wht_amount)}
                        </div>
                      )}
                    </td>
                    <td>
                      <StatusBadge status={c.status} />
                    </td>
                    <td style={{ fontSize: '12.5px', color: 'var(--ink-secondary)', whiteSpace: 'nowrap' }}>
                      {c.payment_date ? (
                        <div>
                          <div className="mono">{formatThaiDate(c.payment_date)}</div>
                          <div style={{ fontSize: '11.5px', color: 'var(--ink-muted)' }}>
                            {c.payment_method ? PAYMENT_METHOD_LABELS[c.payment_method] : ''} · {c.payment_reference}
                          </div>
                        </div>
                      ) : (
                        <span style={{ color: 'var(--accent)', fontWeight: 600 }}>เปิดเพื่อบันทึกจ่าย →</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
