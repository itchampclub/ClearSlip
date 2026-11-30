import { useCallback, useEffect, useState } from 'react';
import type { AuthUser, DashboardData, ExpenseClaim, ExpenseItem, MasterData } from './types';
import { apiRequest } from './lib/api';
import { type BeforeInstallPromptEvent, registerServiceWorker } from './lib/pwa';
import { Layout, type NavTab } from './components/Layout';
import { ClaimFormModal } from './components/ClaimFormModal';
import { IconAlert, IconCheck, IconX } from './components/Icons';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { ClaimsListPage } from './pages/ClaimsListPage';
import { ClaimDetailPage } from './pages/ClaimDetailPage';
import { ApprovalsPage } from './pages/ApprovalsPage';
import { AccountingPage } from './pages/AccountingPage';
import { AdminPage } from './pages/AdminPage';
import { SettingsPage } from './pages/SettingsPage';

interface ToastItem {
  id: number;
  message: string;
  type: 'success' | 'error';
}

const TAB_TITLES: Record<NavTab, string> = {
  dashboard: 'ภาพรวมค่าใช้จ่าย',
  claims: 'รายการเบิกค่าใช้จ่าย',
  approvals: 'อนุมัติรายการเบิก',
  accounting: 'ฝ่ายบัญชีและการจ่ายเงิน',
  admin: 'จัดการข้อมูลหลัก (Admin)',
  settings: 'ตั้งค่าและแจ้งเตือน',
};

export function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem('clearslip-theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [user, setUser] = useState<AuthUser | null>(null);
  const [mode, setMode] = useState<'self-hosted' | 'local-demo' | 'public-demo'>('self-hosted');
  const [authChecked, setAuthChecked] = useState(false);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [selectedClaimId, setSelectedClaimId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [masterData, setMasterData] = useState<MasterData | null>(null);
  const [dashLoading, setDashLoading] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const [claimModalOpen, setClaimModalOpen] = useState(false);
  const [editingClaim, setEditingClaim] = useState<{ claim: ExpenseClaim; items: ExpenseItem[] } | null>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const addToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  // Apply theme to DOM and persist
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.setAttribute('content', theme);
    try {
      localStorage.setItem('clearslip-theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const toggleTheme = () => setTheme((t) => (t === 'light' ? 'dark' : 'light'));

  // Register Service Worker, capture Android/Desktop PWA install prompt, and read ?claim= deep link
  useEffect(() => {
    registerServiceWorker();
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    const claimParam = new URLSearchParams(window.location.search).get('claim');
    if (claimParam) {
      setSelectedClaimId(claimParam);
    }

    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      addToast('ติดตั้งแอป ClearSlip เรียบร้อยแล้ว', 'success');
      setInstallPrompt(null);
    }
  };

  // Check active session on mount
  useEffect(() => {
    apiRequest<{ user: AuthUser | null; mode: typeof mode }>('/api/auth/me')
      .then((res) => {
        setUser(res.user);
        setMode(res.mode);
      })
      .catch(() => setUser(null))
      .finally(() => setAuthChecked(true));
  }, []);

  // Load dashboard, master data & nav badges whenever user or refreshKey changes
  useEffect(() => {
    if (!user) {
      setDashboardData(null);
      setMasterData(null);
      return;
    }
    setDashLoading(true);
    Promise.all([
      apiRequest<DashboardData>('/api/dashboard'),
      apiRequest<MasterData>('/api/master'),
    ])
      .then(([dash, master]) => {
        setDashboardData(dash);
        setMasterData(master);
      })
      .catch(() => {})
      .finally(() => setDashLoading(false));
  }, [user, refreshKey]);

  const handleLogout = async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
    setSelectedClaimId(null);
    setActiveTab('dashboard');
    addToast('ออกจากระบบเรียบร้อยแล้ว', 'success');
  };

  const handleNavigate = (tab: NavTab) => {
    setActiveTab(tab);
    setSelectedClaimId(null);
  };

  const triggerRefresh = () => setRefreshKey((k) => k + 1);

  if (!authChecked) {
    return (
      <div
        style={{
          minHeight: '100dvh',
          display: 'grid',
          placeItems: 'center',
          background: 'var(--bg-canvas)',
          color: 'var(--ink-muted)',
          fontSize: '14px',
        }}
      >
        กำลังตรวจสอบสิทธิ์การใช้งาน...
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <LoginPage
          mode={mode}
          theme={theme}
          onToggleTheme={toggleTheme}
          onLoginSuccess={(u) => {
            setUser(u);
            setActiveTab('dashboard');
            setSelectedClaimId(null);
            triggerRefresh();
            addToast(`ยินดีต้อนรับคุณ${u.name}`, 'success');
          }}
        />
        <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
      </>
    );
  }

  const pageTitle = selectedClaimId ? 'รายละเอียดใบเบิกค่าใช้จ่าย' : TAB_TITLES[activeTab];

  return (
    <>
      <Layout
        user={user}
        activeTab={activeTab}
        pageTitle={pageTitle}
        theme={theme}
        badges={dashboardData?.badges ?? { pending_approval: 0, accounting_queue: 0 }}
        onNavigate={handleNavigate}
        onNewClaim={() => {
          setEditingClaim(null);
          setClaimModalOpen(true);
        }}
        onToggleTheme={toggleTheme}
        onLogout={handleLogout}
      >
        {mode === 'public-demo' && (
          <p role="status" className="card card-pad" style={{ marginBottom: '16px' }}>
            เดโมสาธารณะแบบอ่านอย่างเดียว · ใช้ข้อมูลสมมติ · การบันทึก อัปโหลด และ OCR ปิดอยู่
          </p>
        )}
        {selectedClaimId ? (
          <ClaimDetailPage
            claimId={selectedClaimId}
            user={user}
            refreshKey={refreshKey}
            onBack={() => setSelectedClaimId(null)}
            onEditClaim={(claim, items) => {
              setEditingClaim({ claim, items });
              setClaimModalOpen(true);
            }}
            onChanged={triggerRefresh}
            onToast={addToast}
          />
        ) : activeTab === 'dashboard' ? (
          <DashboardPage
            user={user}
            data={dashboardData}
            loading={dashLoading}
            onNewClaim={() => {
              setEditingClaim(null);
              setClaimModalOpen(true);
            }}
            onOpenClaim={(id) => setSelectedClaimId(id)}
            onGoClaims={() => handleNavigate('claims')}
            onGoApprovals={() => handleNavigate('approvals')}
            onGoAccounting={() => handleNavigate('accounting')}
          />
        ) : activeTab === 'claims' ? (
          <ClaimsListPage
            refreshKey={refreshKey}
            onOpenClaim={(id) => setSelectedClaimId(id)}
            onNewClaim={() => {
              setEditingClaim(null);
              setClaimModalOpen(true);
            }}
            onToast={addToast}
          />
        ) : activeTab === 'approvals' ? (
          <ApprovalsPage
            refreshKey={refreshKey}
            onOpenClaim={(id) => setSelectedClaimId(id)}
            onToast={addToast}
          />
        ) : activeTab === 'accounting' ? (
          <AccountingPage
            refreshKey={refreshKey}
            onOpenClaim={(id) => setSelectedClaimId(id)}
            onToast={addToast}
          />
        ) : activeTab === 'admin' && user.role === 'admin' ? (
          <AdminPage
            onMasterUpdated={triggerRefresh}
            onToast={addToast}
          />
        ) : (
          <SettingsPage
            user={user}
            installPrompt={installPrompt}
            onInstallPwa={handleInstallPwa}
            onOpenAdmin={user.role === 'admin' ? () => handleNavigate('admin') : undefined}
            onUserUpdated={(u) => setUser(u)}
            onToast={addToast}
          />
        )}
      </Layout>

      <ClaimFormModal
        open={claimModalOpen}
        previewOnly={mode === 'public-demo'}
        master={masterData}
        editingClaim={editingClaim}
        onClose={() => {
          setClaimModalOpen(false);
          setEditingClaim(null);
        }}
        onSaved={(claimId) => {
          triggerRefresh();
          setSelectedClaimId(claimId);
        }}
        onToast={addToast}
      />

      <ToastStack toasts={toasts} onDismiss={(id) => setToasts((p) => p.filter((t) => t.id !== id))} />
    </>
  );
}

function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}) {
  if (toasts.length === 0) return null;
  return (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.type}`}>
          <div style={{ color: t.type === 'success' ? 'var(--accent)' : 'var(--danger)', marginTop: 1 }}>
            {t.type === 'success' ? <IconCheck size={16} /> : <IconAlert size={16} />}
          </div>
          <div style={{ flex: 1 }}>{t.message}</div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ width: 24, height: 24, padding: 0 }}
            onClick={() => onDismiss(t.id)}
            aria-label="ปิดการแจ้งเตือน"
          >
            <IconX size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
