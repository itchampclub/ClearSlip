import type { AuthUser, DashboardData, ExpenseType } from '../types';
import { EXPENSE_TYPE_LABELS, formatThaiDate, formatTHB, ROLE_LABELS } from '../lib/format';
import { ExpenseTypeTag, StatusBadge } from '../components/StatusBadge';
import {
  IconCheckShield,
  IconClock,
  IconLedger,
  IconPlus,
  IconReceipt,
  IconWallet,
} from '../components/Icons';

interface Props {
  user: AuthUser;
  data: DashboardData | null;
  loading: boolean;
  onNewClaim: () => void;
  onOpenClaim: (id: string) => void;
  onGoClaims: () => void;
  onGoApprovals: () => void;
  onGoAccounting: () => void;
}

export function DashboardPage({
  user,
  data,
  loading,
  onNewClaim,
  onOpenClaim,
  onGoClaims,
  onGoApprovals,
  onGoAccounting,
}: Props) {
  const s = data?.by_status ?? {};
  const pendingApproval = s.pending_approval ?? { count: 0, total: 0 };
  const approvedAndPayoutCount = (s.approved?.count ?? 0) + (s.pending_payment?.count ?? 0);
  const approvedAndPayoutTotal = (s.approved?.total ?? 0) + (s.pending_payment?.total ?? 0);
  const paid = s.paid ?? { count: 0, total: 0 };
  const revision = s.revision_requested ?? { count: 0, total: 0 };

  const typeMap: Record<ExpenseType, { cnt: number; total: number }> = {
    travel: { cnt: 0, total: 0 },
    general: { cnt: 0, total: 0 },
    advance: { cnt: 0, total: 0 },
  };
  for (const row of data?.by_type ?? []) {
    typeMap[row.expense_type] = { cnt: row.cnt, total: row.total };
  }
  const grandTotalByType =
    typeMap.travel.total + typeMap.general.total + typeMap.advance.total || 1;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header Greeting */}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: '12px',
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div style={{ fontSize: '12.5px', color: 'var(--ink-muted)', fontWeight: 500 }}>
            {user.department} · {ROLE_LABELS[user.role]}
          </div>
          <h1 style={{ margin: '2px 0 0', fontSize: '21px', fontWeight: 700, letterSpacing: '-0.02em' }}>
            สวัสดีคุณ{user.name}
          </h1>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {(user.role === 'manager' || user.role === 'admin') && data && data.badges.pending_approval > 0 && (
            <button type="button" className="btn" onClick={onGoApprovals}>
              <IconCheckShield size={16} />
              รออนุมัติ ({data.badges.pending_approval})
            </button>
          )}
          {(user.role === 'accounting' || user.role === 'admin') && data && data.badges.accounting_queue > 0 && (
            <button type="button" className="btn" onClick={onGoAccounting}>
              <IconLedger size={16} />
              คิวฝ่ายบัญชี ({data.badges.accounting_queue})
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={onNewClaim}>
            <IconPlus size={16} />
            สร้างใบเบิกใหม่
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>รออนุมัติโดยหัวหน้างาน</span>
            <IconClock size={16} />
          </div>
          <div className="kpi-value">{formatTHB(pendingApproval.total)}</div>
          <div className="kpi-sub">{pendingApproval.count} รายการรอพิจารณา</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>อนุมัติแล้ว / รอจ่ายเงิน</span>
            <IconLedger size={16} />
          </div>
          <div className="kpi-value">{formatTHB(approvedAndPayoutTotal)}</div>
          <div className="kpi-sub">{approvedAndPayoutCount} รายการในขั้นตอนบัญชี</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>จ่ายเงินเรียบร้อยแล้ว</span>
            <IconWallet size={16} />
          </div>
          <div className="kpi-value" style={{ color: 'var(--accent)' }}>
            {formatTHB(paid.total)}
          </div>
          <div className="kpi-sub">{paid.count} รายการชำระแล้ว (บาท)</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>ขอข้อมูลเพิ่มเติม / ตีกลับ</span>
            <IconReceipt size={16} />
          </div>
          <div className="kpi-value">{revision.count}</div>
          <div className="kpi-sub">ยอดรวม {formatTHB(revision.total)} บาท</div>
        </div>
      </div>

      {/* Two-column Breakdown & Recent Claims */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          gap: '16px',
          alignItems: 'start',
        }}
      >
        {/* Expense Breakdown by Type */}
        <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <h2 className="card-title">สัดส่วนตามประเภทค่าใช้จ่าย</h2>
            <div style={{ fontSize: '12.5px', color: 'var(--ink-muted)', marginTop: 2 }}>
              ไม่รวมแบบร่างและรายการที่ไม่อนุมัติ
            </div>
          </div>

          {(['travel', 'general', 'advance'] as ExpenseType[]).map((t) => {
            const info = typeMap[t];
            const pct = Math.round((info.total / grandTotalByType) * 100);
            return (
              <div key={t} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '13px' }}>
                  <ExpenseTypeTag type={t} />
                  <span className="mono" style={{ fontWeight: 600 }}>
                    {formatTHB(info.total)} <span style={{ color: 'var(--ink-muted)', fontWeight: 400 }}>({info.cnt})</span>
                  </span>
                </div>
                <div
                  style={{
                    height: '7px',
                    borderRadius: '999px',
                    background: 'var(--bg-subtle)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${info.total > 0 ? Math.max(pct, 4) : 0}%`,
                      height: '100%',
                      background:
                        t === 'travel'
                          ? 'var(--accent)'
                          : t === 'advance'
                            ? 'var(--status-payout-ink)'
                            : 'var(--status-approved-ink)',
                      borderRadius: '999px',
                      transition: 'width 0.3s ease',
                    }}
                  />
                </div>
              </div>
            );
          })}

          <div
            style={{
              borderTop: '1px solid var(--border)',
              paddingTop: '12px',
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '13px',
            }}
          >
            <span style={{ color: 'var(--ink-secondary)' }}>รวมยอดส่งเบิกทั้งหมด</span>
            <strong className="mono">
              {formatTHB(typeMap.travel.total + typeMap.general.total + typeMap.advance.total)} บาท
            </strong>
          </div>
        </div>

        {/* Recent Claims */}
        <div className="card" style={{ gridColumn: 'span 2', minWidth: 0 }}>
          <div className="card-header">
            <h2 className="card-title">รายการเบิกล่าสุด</h2>
            <button type="button" className="btn btn-sm" onClick={onGoClaims}>
              ดูทั้งหมด
            </button>
          </div>

          {loading && !data ? (
            <div style={{ padding: '28px', textAlign: 'center', color: 'var(--ink-muted)' }}>
              กำลังโหลดข้อมูล...
            </div>
          ) : (data?.recent_claims.length ?? 0) === 0 ? (
            <div style={{ padding: '28px', textAlign: 'center', color: 'var(--ink-muted)' }}>
              ยังไม่มีรายการเบิกค่าใช้จ่าย
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {data!.recent_claims.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onOpenClaim(c.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    padding: '13px 18px',
                    border: 'none',
                    borderBottom: '1px solid var(--border)',
                    background: 'transparent',
                    cursor: 'pointer',
                    textAlign: 'left',
                    width: '100%',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--bg-hover)')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span className="mono" style={{ fontSize: '12px', color: 'var(--ink-muted)', fontWeight: 600 }}>
                        {c.claim_no}
                      </span>
                      <span style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                        {EXPENSE_TYPE_LABELS[c.expense_type]}
                      </span>
                      <span style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                        · {formatThaiDate(c.incurred_date)}
                      </span>
                    </div>
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: '14px',
                        marginTop: '3px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {c.title}
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--ink-secondary)', marginTop: 1 }}>
                      {c.employee_name} · {c.employee_department}
                    </div>
                  </div>

                  <div style={{ textAlign: 'right', flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 5 }}>
                    <span className="mono" style={{ fontWeight: 700, fontSize: '14.5px' }}>
                      {formatTHB(c.total_amount)}
                    </span>
                    <StatusBadge status={c.status} />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
