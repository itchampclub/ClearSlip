import React, { useEffect, useState } from 'react';
import type { AuditLog, AuthUser } from '../types';
import { apiRequest } from '../lib/api';
import { ALL_THAI_BANKS, formatThaiDateTime, ROLE_LABELS, THAI_BANK_GROUPS } from '../lib/format';
import {
  type BeforeInstallPromptEvent,
  getCurrentPushSubscription,
  isIOS,
  isPushSupported,
  isStandaloneMode,
  subscribeWebPush,
  unsubscribeWebPush,
} from '../lib/pwa';
import { IconBell, IconLock, IconSliders, IconSmartphone } from '../components/Icons';

interface Props {
  user: AuthUser;
  installPrompt: BeforeInstallPromptEvent | null;
  onInstallPwa: () => void;
  onOpenAdmin?: () => void;
  onUserUpdated: (user: AuthUser) => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

export function SettingsPage({
  user,
  installPrompt,
  onInstallPwa,
  onOpenAdmin,
  onUserUpdated,
  onToast,
}: Props) {
  const [name, setName] = useState(user.name);
  const initialIsCustom = Boolean(user.bank_name) && !ALL_THAI_BANKS.includes(user.bank_name);
  const [bankSelect, setBankSelect] = useState(initialIsCustom ? '__custom__' : user.bank_name);
  const [customBankName, setCustomBankName] = useState(initialIsCustom ? user.bank_name : '');
  const [bankNo, setBankNo] = useState(user.bank_account_no);
  const [bankAccName, setBankAccName] = useState(user.bank_account_name);
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);

  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [usersList, setUsersList] = useState<any[]>([]);

  // PWA & Web Push state
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushDevicesCount, setPushDevicesCount] = useState(0);
  const [pushBusy, setPushBusy] = useState(false);
  const iosDevice = isIOS();
  const standalone = isStandaloneMode();
  const pushSupported = isPushSupported();

  const refreshPushState = async () => {
    try {
      const [sub, status] = await Promise.all([
        getCurrentPushSubscription(),
        apiRequest<{ count: number }>('/api/push/status'),
      ]);
      setPushSubscribed(Boolean(sub));
      setPushDevicesCount(status.count);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    refreshPushState();
    if (user.role === 'admin' || user.role === 'accounting') {
      apiRequest<{ logs: AuditLog[] }>('/api/audit-logs')
        .then((res) => setAuditLogs(res.logs))
        .catch(() => {});
    }
    if (user.role !== 'employee') {
      apiRequest<{ users: any[] }>('/api/users')
        .then((res) => setUsersList(res.users))
        .catch(() => {});
    }
  }, [user.role]);

  const handleTogglePush = async () => {
    setPushBusy(true);
    try {
      if (pushSubscribed) {
        await unsubscribeWebPush();
        onToast('ปิดรับการแจ้งเตือนบนอุปกรณ์นี้แล้ว', 'success');
      } else {
        await subscribeWebPush();
        onToast('เปิดรับการแจ้งเตือน Web Push บนอุปกรณ์นี้เรียบร้อยแล้ว', 'success');
      }
      await refreshPushState();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ตั้งค่าการแจ้งเตือนไม่สำเร็จ', 'error');
    } finally {
      setPushBusy(false);
    }
  };

  const handleTestPush = async () => {
    setPushBusy(true);
    try {
      await apiRequest('/api/push/test', { method: 'POST' });
      onToast('ส่งข้อความทดสอบแจ้งเตือนแล้ว กรุณาตรวจสอบแถบแจ้งเตือนของอุปกรณ์', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ส่งข้อความทดสอบไม่สำเร็จ', 'error');
    } finally {
      setPushBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedBankName = bankSelect === '__custom__' ? customBankName.trim() : bankSelect;
    setSavingProfile(true);
    try {
      const res = await apiRequest<{ user: AuthUser }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          bank_name: resolvedBankName,
          bank_account_no: bankNo,
          bank_account_name: bankAccName,
        }),
      });
      onUserUpdated(res.user);
      onToast('บันทึกข้อมูลส่วนตัวและบัญชีรับเงินแล้ว', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'บันทึกข้อมูลไม่สำเร็จ', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPwd(true);
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      setCurrentPassword('');
      setNewPassword('');
      onToast('เปลี่ยนรหัสผ่านเรียบร้อยแล้ว และยกเลิกเซสชันอื่นทั้งหมดเพื่อความปลอดภัย', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'เปลี่ยนรหัสผ่านไม่สำเร็จ', 'error');
    } finally {
      setSavingPwd(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Mobile shortcut to Admin Master Data */}
      {user.role === 'admin' && onOpenAdmin && (
        <div
          className="card card-pad mobile-only"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            borderColor: 'var(--accent-border)',
            background: 'var(--accent-soft)',
          }}
        >
          <div>
            <div style={{ fontWeight: 700, fontSize: '14px' }}>ศูนย์จัดการข้อมูลหลัก (Admin)</div>
            <div style={{ fontSize: '12px', color: 'var(--ink-secondary)' }}>
              จัดการประเภทการเบิก หมวดหมู่ ศูนย์ต้นทุน และพนักงาน
            </div>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={onOpenAdmin}>
            <IconSliders size={14} />
            เปิดจัดการ
          </button>
        </div>
      )}

      {/* PWA Add to Home Screen & Web Push Notification Card */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          gap: '16px',
        }}
      >
        <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <IconSmartphone size={18} />
            <h2 className="card-title">ติดตั้งเป็นแอปบนหน้าจอ (PWA)</h2>
          </div>
          <p style={{ margin: 0, fontSize: '13px', color: 'var(--ink-secondary)' }}>
            เพิ่ม ClearSlip ไว้บนหน้าจอโฮมของมือถือ (iOS / Android) หรือคอมพิวเตอร์ เพื่อเปิดใช้งานแบบเต็มหน้าจอเหมือนแอปจริง
          </p>

          {standalone ? (
            <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--accent)' }}>
              กำลังใช้งานในโหมดแอป PWA (Installed) เรียบร้อยแล้ว
            </div>
          ) : installPrompt ? (
            <div>
              <button type="button" className="btn btn-primary btn-sm" onClick={onInstallPwa}>
                ติดตั้งแอป ClearSlip ลงอุปกรณ์นี้
              </button>
            </div>
          ) : iosDevice ? (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: '8px',
                background: 'var(--bg-subtle)',
                fontSize: '12.5px',
                color: 'var(--ink-secondary)',
                lineHeight: 1.6,
              }}
            >
              <strong>วิธีติดตั้งบน iPhone / iPad (Safari):</strong>
              <div>1. แตะปุ่ม <strong>แชร์ (Share)</strong> ที่แถบด้านล่างของ Safari</div>
              <div>2. เลือก <strong>เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)</strong></div>
              <div>3. แตะ <strong>เพิ่ม (Add)</strong> แล้วเปิดแอปจากไอคอนบนหน้าจอโฮม</div>
            </div>
          ) : (
            <div style={{ fontSize: '12.5px', color: 'var(--ink-muted)' }}>
              เปิดผ่านเมนูเบราว์เซอร์แล้วเลือก "ติดตั้งแอป" หรือ "Add to Home Screen"
            </div>
          )}
        </div>

        <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <IconBell size={18} />
              <h2 className="card-title">การแจ้งเตือน (PWA Web Push)</h2>
            </div>
            <span className="mono" style={{ fontSize: '11.5px', color: 'var(--ink-muted)' }}>
              {pushDevicesCount} อุปกรณ์
            </span>
          </div>

          <p style={{ margin: 0, fontSize: '13px', color: 'var(--ink-secondary)' }}>
            รับการแจ้งเตือนแบบเรียลไทม์เมื่อมีใบเบิกรออนุมัติ หัวหน้างานอนุมัติ/ตีกลับ หรือฝ่ายบัญชีโอนเงินเรียบร้อยแล้ว
          </p>

          {iosDevice && !standalone ? (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: '8px',
                background: 'var(--status-pending-bg)',
                color: 'var(--status-pending-ink)',
                fontSize: '12.5px',
              }}
            >
              บน iOS (16.4+) กรุณาติดตั้งแอปลงหน้าจอโฮมก่อน แล้วเปิดผ่านไอคอนแอปเพื่อเปิดใช้งาน Web Push Notification
            </div>
          ) : (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: 2 }}>
              <button
                type="button"
                className={`btn btn-sm ${pushSubscribed ? '' : 'btn-primary'}`}
                onClick={handleTogglePush}
                disabled={pushBusy || !pushSupported}
              >
                {pushBusy
                  ? 'กำลังดำเนินการ...'
                  : pushSubscribed
                    ? 'ปิดการแจ้งเตือนบนอุปกรณ์นี้'
                    : 'เปิดรับการแจ้งเตือน'}
              </button>
              {pushSubscribed && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={handleTestPush}
                  disabled={pushBusy}
                >
                  ทดสอบส่งการแจ้งเตือน
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
          gap: '16px',
          alignItems: 'start',
        }}
      >
        {/* Profile & Bank Account */}
        <div className="card card-pad">
          <h2 className="card-title" style={{ marginBottom: '4px' }}>
            ข้อมูลพนักงานและบัญชีรับเงิน
          </h2>
          <p style={{ margin: '0 0 16px', fontSize: '13px', color: 'var(--ink-muted)' }}>
            ฝ่ายบัญชีจะใช้เลขบัญชีนี้ในการโอนเงินคืนค่าใช้จ่ายให้คุณ
          </p>

          <form onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div className="field">
                <span className="label">รหัสพนักงาน</span>
                <div className="input mono" style={{ display: 'flex', alignItems: 'center', background: 'var(--bg-subtle)' }}>
                  {user.employee_code}
                </div>
              </div>
              <div className="field">
                <span className="label">บทบาทสิทธิ์</span>
                <div className="input" style={{ display: 'flex', alignItems: 'center', background: 'var(--bg-subtle)' }}>
                  {ROLE_LABELS[user.role]}
                </div>
              </div>
            </div>

            <div className="field">
              <label className="label" htmlFor="prof-name">
                ชื่อ-นามสกุล
              </label>
              <input id="prof-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>

            <div className="field">
              <label className="label" htmlFor="prof-bank">
                ธนาคารรับเงิน
              </label>
              <select
                id="prof-bank"
                className="select"
                value={bankSelect}
                onChange={(e) => setBankSelect(e.target.value)}
              >
                <option value="">-- เลือกธนาคารรับเงิน --</option>
                {THAI_BANK_GROUPS.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {group.banks.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </optgroup>
                ))}
                <option value="__custom__">อื่นๆ (กรอกชื่อธนาคารเอง)</option>
              </select>
              {bankSelect === '__custom__' && (
                <input
                  className="input"
                  style={{ marginTop: 6 }}
                  placeholder="ระบุชื่อธนาคารหรือช่องทางรับเงิน..."
                  value={customBankName}
                  onChange={(e) => setCustomBankName(e.target.value)}
                  required
                />
              )}
            </div>

            <div className="field">
              <label className="label" htmlFor="prof-bank-no">
                เลขที่บัญชีธนาคาร / พร้อมเพย์
              </label>
              <input
                id="prof-bank-no"
                className="input mono"
                placeholder="xxx-x-xxxxx-x"
                value={bankNo}
                onChange={(e) => setBankNo(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="label" htmlFor="prof-bank-name">
                ชื่อบัญชีผู้รับเงิน
              </label>
              <input
                id="prof-bank-name"
                className="input"
                value={bankAccName}
                onChange={(e) => setBankAccName(e.target.value)}
              />
            </div>

            <button type="submit" className="btn btn-primary" disabled={savingProfile}>
              {savingProfile ? 'กำลังบันทึก...' : 'บันทึกข้อมูลบัญชี'}
            </button>
          </form>
        </div>

        {/* Security & Password */}
        <div className="card card-pad">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: '4px' }}>
            <IconLock size={17} />
            <h2 className="card-title">ความปลอดภัยและรหัสผ่าน</h2>
          </div>
          <p style={{ margin: '0 0 16px', fontSize: '13px', color: 'var(--ink-muted)' }}>
            รหัสผ่านเข้ารหัสด้วย PBKDF2-SHA256 (100,000 รอบ) และเซสชันใช้คุกกี้ HttpOnly
          </p>

          <form onSubmit={handleChangePassword} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div className="field">
              <label className="label" htmlFor="cur-pwd">
                รหัสผ่านปัจจุบัน
              </label>
              <input
                id="cur-pwd"
                type="password"
                className="input"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label className="label" htmlFor="new-pwd">
                รหัสผ่านใหม่ (อย่างน้อย 8 ตัวอักษร)
              </label>
              <input
                id="new-pwd"
                type="password"
                minLength={8}
                className="input"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
            </div>
            <button type="submit" className="btn" disabled={savingPwd}>
              {savingPwd ? 'กำลังอัปเดต...' : 'เปลี่ยนรหัสผ่าน'}
            </button>
          </form>
        </div>
      </div>

      {/* Directory for Manager/Accounting/Admin */}
      {usersList.length > 0 && (
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">รายชื่อพนักงานและสายการอนุมัติ ({usersList.length})</h2>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>รหัส</th>
                  <th>ชื่อ-นามสกุล</th>
                  <th>แผนก / ตำแหน่ง</th>
                  <th>บทบาท</th>
                  <th>หัวหน้าผู้อนุมัติ</th>
                  <th>บัญชีรับเงิน</th>
                </tr>
              </thead>
              <tbody>
                {usersList.map((u) => (
                  <tr key={u.id}>
                    <td className="mono" style={{ fontWeight: 600 }}>{u.employee_code}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{u.name}</div>
                      <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>{u.email}</div>
                    </td>
                    <td>
                      <div>{u.department}</div>
                      <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>{u.position}</div>
                    </td>
                    <td>{ROLE_LABELS[u.role as keyof typeof ROLE_LABELS] || u.role}</td>
                    <td>{u.manager_name || '-'}</td>
                    <td className="mono" style={{ fontSize: '12px' }}>
                      {u.bank_name} {u.bank_account_no}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* System Audit Log for Admin/Accounting */}
      {auditLogs.length > 0 && (
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">บันทึกการตรวจสอบความปลอดภัยล่าสุด (Audit Log)</h2>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>วัน-เวลา</th>
                  <th>เลขที่ใบเบิก</th>
                  <th>ผู้ดำเนินการ</th>
                  <th>การกระทำ</th>
                  <th>รายละเอียด</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.slice(0, 20).map((log) => (
                  <tr key={log.id}>
                    <td className="mono" style={{ fontSize: '12px', whiteSpace: 'nowrap' }}>
                      {formatThaiDateTime(log.created_at)}
                    </td>
                    <td className="mono" style={{ fontSize: '12.5px', fontWeight: 600 }}>
                      {log.claim_no || '-'}
                    </td>
                    <td>{log.actor_name || 'ระบบ'}</td>
                    <td className="mono" style={{ fontSize: '12px' }}>{log.action}</td>
                    <td style={{ fontSize: '12.5px', color: 'var(--ink-secondary)' }}>{log.note || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
