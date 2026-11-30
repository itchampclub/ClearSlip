import React, { useState } from 'react';
import type { AuthUser } from '../types';
import { apiRequest } from '../lib/api';
import {
  IconBrand,
  IconCheckShield,
  IconLock,
  IconMoon,
  IconSun,
} from '../components/Icons';

interface Props {
  mode: 'self-hosted' | 'local-demo' | 'public-demo';
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onLoginSuccess: (user: AuthUser) => void;
}

const DEMO_ACCOUNTS = [
  { role: 'พนักงาน', email: 'emp@example.com', name: 'พนักงานตัวอย่าง 1', desc: 'กรอกใบเบิก แนบใบเสร็จ ติดตามสถานะ' },
  { role: 'หัวหน้างาน', email: 'mgr@example.com', name: 'หัวหน้างานตัวอย่าง', desc: 'ตรวจสอบและอนุมัติ/ตีกลับใบเบิกทีม' },
  { role: 'ฝ่ายบัญชี', email: 'acc@example.com', name: 'เจ้าหน้าที่บัญชีตัวอย่าง', desc: 'ตรวจใบกำกับ ตั้งรอจ่าย บันทึกโอน ส่งออก Excel' },
  { role: 'ผู้ดูแลระบบ', email: 'admin@example.com', name: 'ผู้ดูแลระบบตัวอย่าง', desc: 'สิทธิ์ครบทุกขั้นตอนและดู Audit Log' },
];

export function LoginPage({ mode, theme, onToggleTheme, onLoginSuccess }: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{ user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      onLoginSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถเข้าสู่ระบบได้');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
        background: 'var(--bg-canvas)',
      }}
    >
      {/* Left Editorial Brand Panel */}
      <div
        style={{
          padding: '40px clamp(24px, 5vw, 56px)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          borderRight: '1px solid var(--border)',
          background: 'var(--bg-surface)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '11px' }}>
            <div className="brand-mark">
              <IconBrand size={20} />
            </div>
            <div>
              <div className="brand-title">ClearSlip</div>
              <div className="brand-sub">Employee Expense & Payout Ledger</div>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-sm"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? 'เปลี่ยนเป็นโหมดมืด' : 'เปลี่ยนเป็นโหมดสว่าง'}
          >
            {theme === 'light' ? <IconMoon size={15} /> : <IconSun size={15} />}
            {theme === 'light' ? 'โหมดมืด' : 'โหมดสว่าง'}
          </button>
        </div>

        <div style={{ maxWidth: 460, margin: '48px 0' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '4px 10px',
              borderRadius: '999px',
              background: 'var(--accent-soft)',
              color: 'var(--accent)',
              fontSize: '12px',
              fontWeight: 600,
              marginBottom: '16px',
            }}
          >
            <IconCheckShield size={14} />
            Cloudflare Workers + D1 + R2 Private Vault
          </div>

          <h1
            style={{
              fontSize: 'clamp(26px, 3.2vw, 34px)',
              lineHeight: 1.22,
              letterSpacing: '-0.025em',
              margin: '0 0 14px',
              fontWeight: 700,
            }}
          >
            เบิกค่าใช้จ่าย อนุมัติ และบันทึกจ่ายเงิน ครบจบในระบบเดียว
          </h1>

          <p style={{ color: 'var(--ink-secondary)', fontSize: '14.5px', margin: '0 0 28px', lineHeight: 1.65 }}>
            ออกแบบเพื่อการใช้งานจริงบนมือถือและคอมพิวเตอร์ รองรับค่าเดินทาง ค่าใช้จ่ายทั่วไป และเงินยืมล่วงหน้า
            พร้อมตรวจสอบใบเสร็จอย่างปลอดภัยและส่งออกไฟล์ Excel สำหรับฝ่ายบัญชีได้ทันที
          </p>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '12px',
              borderTop: '1px solid var(--border)',
              paddingTop: '20px',
            }}
          >
            <div>
              <div style={{ fontWeight: 600, fontSize: '13.5px' }}>ยืนยันตัวตนปลอดภัย</div>
              <div style={{ fontSize: '12.5px', color: 'var(--ink-muted)', marginTop: 2 }}>
                PBKDF2-SHA256, HttpOnly Session Cookie และ RBAC แยกสิทธิ์
              </div>
            </div>
            <div>
              <div style={{ fontWeight: 600, fontSize: '13.5px' }}>เอกสารใบเสร็จส่วนตัว</div>
              <div style={{ fontSize: '12.5px', color: 'var(--ink-muted)', marginTop: 2 }}>
                ตรวจ Magic Bytes + SHA-256 และจัดเก็บบน R2 แบบจำกัดสิทธิ์
              </div>
            </div>
          </div>
        </div>

        <div style={{ fontSize: '12px', color: 'var(--ink-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
          <IconLock size={13} />
          ทุกการเปลี่ยนแปลงสถานะถูกบันทึกใน Audit Trail อย่างสมบูรณ์
        </div>
      </div>

      {/* Right Sign-in Panel */}
      <div
        style={{
          padding: '40px clamp(20px, 5vw, 56px)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <div style={{ width: '100%', maxWidth: 420, display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div className="card card-pad">
            <h2 style={{ margin: '0 0 4px', fontSize: '18px', fontWeight: 700 }}>เข้าสู่ระบบ</h2>
            <p style={{ margin: '0 0 18px', fontSize: '13px', color: 'var(--ink-muted)' }}>
              {mode === 'self-hosted' ? 'กรอกอีเมลองค์กรและรหัสผ่าน' : 'เลือกบัญชีตัวอย่างด้านล่าง แล้วกดเข้าสู่ระบบ'}
            </p>

            {error && (
              <div
                role="alert"
                style={{
                  padding: '10px 12px',
                  borderRadius: '8px',
                  background: 'var(--danger-soft)',
                  color: 'var(--danger)',
                  fontSize: '13px',
                  fontWeight: 500,
                  marginBottom: '14px',
                }}
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '13px' }}>
              <div className="field">
                <label className="label" htmlFor="login-email">
                  อีเมลพนักงาน
                </label>
                <input
                  id="login-email"
                  type="email"
                  className="input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="username"
                />
              </div>

              <div className="field">
                <label className="label" htmlFor="login-password">
                  รหัสผ่าน
                </label>
                <input
                  id="login-password"
                  type="password"
                  className="input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                />
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                style={{ width: '100%', height: '40px', marginTop: '4px' }}
                disabled={loading}
              >
                {loading ? 'กำลังตรวจสอบสิทธิ์...' : 'เข้าสู่ระบบ'}
              </button>
            </form>
          </div>

          {mode !== 'self-hosted' && <div className="card card-pad">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
              <span style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--ink-secondary)' }}>
                บัญชีทดสอบตามบทบาท (คลิกเพื่อกรอกอัตโนมัติ)
              </span>
              <span className="mono" style={{ fontSize: '11px', color: 'var(--ink-muted)' }}>
                demo-clearslip
              </span>
            </div>

            {mode === 'public-demo' && (
              <p style={{fontSize: '12px', marginBlock: '0 10px'}}>
                เดโมใช้ข้อมูลสมมติสำหรับเปิดดูและทดลองส่งออก Excel จำกัดคำขอ และปิดการบันทึก อัปโหลด และ OCR
              </p>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              {DEMO_ACCOUNTS.map((acc) => {
                const selected = email === acc.email;
                return (
                  <button
                    key={acc.email}
                    type="button"
                    onClick={() => {
                      setEmail(acc.email);
                      setPassword('demo-clearslip');
                      setError('');
                    }}
                    style={{
                      textAlign: 'left',
                      padding: '9px 10px',
                      borderRadius: '8px',
                      border: selected ? '1.5px solid var(--accent)' : '1px solid var(--border)',
                      background: selected ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontWeight: 600, fontSize: '12.5px', color: selected ? 'var(--accent)' : 'var(--ink)' }}>
                      {acc.role}
                    </div>
                    <div style={{ fontSize: '11.5px', color: 'var(--ink-secondary)', marginTop: 1 }}>
                      {acc.name}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--ink-muted)', marginTop: 2, lineHeight: 1.35 }}>
                      {acc.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>}
        </div>
      </div>
    </div>
  );
}
