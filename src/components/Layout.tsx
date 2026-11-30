import React from 'react';
import type { AuthUser } from '../types';
import { getInitials, ROLE_LABELS } from '../lib/format';
import {
  IconBrand,
  IconCheckShield,
  IconDashboard,
  IconLedger,
  IconLogout,
  IconMoon,
  IconPlus,
  IconReceipt,
  IconSettings,
  IconSliders,
  IconSun,
} from './Icons';

export type NavTab = 'dashboard' | 'claims' | 'approvals' | 'accounting' | 'admin' | 'settings';

interface Props {
  user: AuthUser;
  activeTab: NavTab;
  pageTitle: string;
  theme: 'light' | 'dark';
  badges: { pending_approval: number; accounting_queue: number };
  onNavigate: (tab: NavTab) => void;
  onNewClaim: () => void;
  onToggleTheme: () => void;
  onLogout: () => void;
  topbarExtra?: React.ReactNode;
  children: React.ReactNode;
}

export function Layout({
  user,
  activeTab,
  pageTitle,
  theme,
  badges,
  onNavigate,
  onNewClaim,
  onToggleTheme,
  onLogout,
  topbarExtra,
  children,
}: Props) {
  const canApprove = user.role === 'manager' || user.role === 'admin';
  const canAccount = user.role === 'accounting' || user.role === 'admin';

  return (
    <div className="app-shell">
      {/* Desktop Sidebar */}
      <aside className="sidebar" aria-label="เมนูหลัก">
        <div className="sidebar-brand">
          <div className="brand-mark">
            <IconBrand size={20} />
          </div>
          <div>
            <div className="brand-title">ClearSlip</div>
            <div className="brand-sub">ระบบเบิกจ่ายพนักงาน</div>
          </div>
        </div>

        <nav className="sidebar-nav">
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%', marginBottom: '12px', height: '38px' }}
            onClick={onNewClaim}
          >
            <IconPlus size={16} />
            สร้างใบเบิกค่าใช้จ่าย
          </button>

          <div className="nav-section-label">การทำงาน</div>

          <button
            type="button"
            className={`nav-item ${activeTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => onNavigate('dashboard')}
          >
            <IconDashboard size={17} />
            <span>ภาพรวม</span>
          </button>

          <button
            type="button"
            className={`nav-item ${activeTab === 'claims' ? 'active' : ''}`}
            onClick={() => onNavigate('claims')}
          >
            <IconReceipt size={17} />
            <span>รายการเบิกทั้งหมด</span>
          </button>

          {canApprove && (
            <button
              type="button"
              className={`nav-item ${activeTab === 'approvals' ? 'active' : ''}`}
              onClick={() => onNavigate('approvals')}
            >
              <IconCheckShield size={17} />
              <span>อนุมัติรายการ</span>
              {badges.pending_approval > 0 && (
                <span className="nav-badge">{badges.pending_approval}</span>
              )}
            </button>
          )}

          {canAccount && (
            <button
              type="button"
              className={`nav-item ${activeTab === 'accounting' ? 'active' : ''}`}
              onClick={() => onNavigate('accounting')}
            >
              <IconLedger size={17} />
              <span>ฝ่ายบัญชีและการจ่ายเงิน</span>
              {badges.accounting_queue > 0 && (
                <span className="nav-badge">{badges.accounting_queue}</span>
              )}
            </button>
          )}

          <div className="nav-section-label" style={{ marginTop: '10px' }}>
            บัญชีและความปลอดภัย
          </div>

          {user.role === 'admin' && (
            <button
              type="button"
              className={`nav-item ${activeTab === 'admin' ? 'active' : ''}`}
              onClick={() => onNavigate('admin')}
            >
              <IconSliders size={17} />
              <span>จัดการข้อมูลหลัก</span>
            </button>
          )}

          <button
            type="button"
            className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => onNavigate('settings')}
          >
            <IconSettings size={17} />
            <span>ตั้งค่าและแจ้งเตือน</span>
          </button>
        </nav>

        <div className="sidebar-footer">
          <div className="user-chip">
            <div className="avatar">{getInitials(user.name)}</div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                style={{
                  fontWeight: 600,
                  fontSize: '13px',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {user.name}
              </div>
              <div style={{ fontSize: '11.5px', color: 'var(--ink-muted)' }}>
                {ROLE_LABELS[user.role]} · {user.employee_code}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '6px' }}>
            <button
              type="button"
              className="btn btn-sm"
              style={{ flex: 1 }}
              onClick={onToggleTheme}
              aria-label={theme === 'light' ? 'เปลี่ยนเป็นโหมดมืด' : 'เปลี่ยนเป็นโหมดสว่าง'}
            >
              {theme === 'light' ? <IconMoon size={15} /> : <IconSun size={15} />}
              {theme === 'light' ? 'โหมดมืด' : 'โหมดสว่าง'}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-icon"
              onClick={onLogout}
              title="ออกจากระบบ"
              aria-label="ออกจากระบบ"
            >
              <IconLogout size={15} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="main-area">
        <header className="topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <div
              className="brand-mark mobile-only"
              style={{ width: 28, height: 28, borderRadius: 7 }}
            >
              <IconBrand size={16} />
            </div>
            <div
              className="topbar-title"
              style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
            >
              {pageTitle}
            </div>
          </div>

          <div className="topbar-actions">
            {topbarExtra}
            <button
              type="button"
              className="btn btn-icon btn-sm mobile-only"
              onClick={onToggleTheme}
              aria-label={theme === 'light' ? 'เปลี่ยนเป็นโหมดมืด' : 'เปลี่ยนเป็นโหมดสว่าง'}
            >
              {theme === 'light' ? <IconMoon size={16} /> : <IconSun size={16} />}
            </button>
            <button
              type="button"
              className="btn btn-icon btn-sm mobile-only"
              onClick={onLogout}
              aria-label="ออกจากระบบ"
            >
              <IconLogout size={16} />
            </button>
          </div>
        </header>

        <main className="page-content">{children}</main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="mobile-bottom-nav" aria-label="แถบนำทางมือถือ">
        <button
          type="button"
          className={`mobile-nav-btn ${activeTab === 'dashboard' ? 'active' : ''}`}
          onClick={() => onNavigate('dashboard')}
        >
          <IconDashboard size={19} />
          <span>ภาพรวม</span>
        </button>

        <button
          type="button"
          className={`mobile-nav-btn ${activeTab === 'claims' ? 'active' : ''}`}
          onClick={() => onNavigate('claims')}
        >
          <IconReceipt size={19} />
          <span>ใบเบิก</span>
        </button>

        <button type="button" className="mobile-nav-btn primary-fab" onClick={onNewClaim}>
          <IconPlus size={19} />
          <span>เบิกใหม่</span>
        </button>

        {canApprove && (
          <button
            type="button"
            className={`mobile-nav-btn ${activeTab === 'approvals' ? 'active' : ''}`}
            onClick={() => onNavigate('approvals')}
          >
            <IconCheckShield size={19} />
            <span>อนุมัติ</span>
            {badges.pending_approval > 0 && (
              <span className="mobile-badge-dot">{badges.pending_approval}</span>
            )}
          </button>
        )}

        {canAccount && (
          <button
            type="button"
            className={`mobile-nav-btn ${activeTab === 'accounting' ? 'active' : ''}`}
            onClick={() => onNavigate('accounting')}
          >
            <IconLedger size={19} />
            <span>บัญชี</span>
            {badges.accounting_queue > 0 && (
              <span className="mobile-badge-dot">{badges.accounting_queue}</span>
            )}
          </button>
        )}

        <button
          type="button"
          className={`mobile-nav-btn ${activeTab === 'settings' ? 'active' : ''}`}
          onClick={() => onNavigate('settings')}
        >
          <IconSettings size={19} />
          <span>ตั้งค่า</span>
        </button>
      </nav>
    </div>
  );
}
