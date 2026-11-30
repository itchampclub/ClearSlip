import React, { useEffect, useState } from 'react';
import type { MasterData, UserRole } from '../types';
import { apiRequest } from '../lib/api';
import { formatTHB, ROLE_LABELS } from '../lib/format';
import { IconPlus, IconTrash } from '../components/Icons';

interface Props {
  onMasterUpdated: () => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

type AdminSection = 'types' | 'categories' | 'cost_centers' | 'users' | 'policy';

export function AdminPage({ onMasterUpdated, onToast }: Props) {
  const [section, setSection] = useState<AdminSection>('types');
  const [master, setMaster] = useState<MasterData | null>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Forms
  const [typeCode, setTypeCode] = useState('');
  const [typeName, setTypeName] = useState('');
  const [typeDesc, setTypeDesc] = useState('');
  const [typeDueDate, setTypeDueDate] = useState(false);

  const [catType, setCatType] = useState('travel');
  const [catName, setCatName] = useState('');
  const [catGl, setCatGl] = useState('');
  const [catVat, setCatVat] = useState(false);
  const [catMax, setCatMax] = useState('');

  const [ccCode, setCcCode] = useState('');
  const [ccName, setCcName] = useState('');
  const [ccBudget, setCcBudget] = useState('');

  const [companyName, setCompanyName] = useState('');
  const [companyTaxId, setCompanyTaxId] = useState('');
  const [receiptMin, setReceiptMin] = useState('500');
  const [lockDate, setLockDate] = useState('');

  const [uCode, setUCode] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uName, setUName] = useState('');
  const [uDept, setUDept] = useState('');
  const [uPos, setUPos] = useState('');
  const [uRole, setURole] = useState<UserRole>('employee');
  const [uManager, setUManager] = useState('');
  const [uPassword, setUPassword] = useState('');

  const loadAll = async () => {
    setLoading(true);
    try {
      const [mRes, uRes] = await Promise.all([
        apiRequest<MasterData>('/api/master?all=1'),
        apiRequest<{ users: any[] }>('/api/users'),
      ]);
      setMaster(mRes);
      setUsers(uRes.users);
      if (mRes.expense_types.length > 0 && !mRes.expense_types.some((t) => t.code === catType)) {
        setCatType(mRes.expense_types[0].code);
      }
      setCompanyName(mRes.settings.company_name || '');
      setCompanyTaxId(mRes.settings.company_tax_id || '');
      setReceiptMin(mRes.settings.receipt_required_min_amount || '500');
      setLockDate(mRes.settings.accounting_lock_date || '');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'โหลดข้อมูลหลักไม่สำเร็จ', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const refresh = async () => {
    await loadAll();
    onMasterUpdated();
  };

  const handleSaveType = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiRequest('/api/master/expense-types', {
        method: 'POST',
        body: JSON.stringify({
          code: typeCode.trim().toLowerCase(),
          name: typeName.trim(),
          description: typeDesc.trim(),
          requires_due_date: typeDueDate,
          is_active: true,
        }),
      });
      setTypeCode('');
      setTypeName('');
      setTypeDesc('');
      setTypeDueDate(false);
      onToast('บันทึกประเภทการเบิกเรียบร้อยแล้ว', 'success');
      await refresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleType = async (t: any) => {
    setBusy(true);
    try {
      await apiRequest('/api/master/expense-types', {
        method: 'POST',
        body: JSON.stringify({
          code: t.code,
          name: t.name,
          description: t.description,
          requires_due_date: Boolean(t.requires_due_date),
          is_active: !t.is_active,
          sort_order: t.sort_order,
        }),
      });
      await refresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'อัปเดตสถานะไม่สำเร็จ', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteType = async (code: string) => {
    if (!window.confirm(`ยืนยันการลบ/ปิดใช้งานประเภท "${code}"?`)) return;
    setBusy(true);
    try {
      const res = await apiRequest<{ deactivated?: boolean }>(`/api/master/expense-types/${code}`, {
        method: 'DELETE',
      });
      onToast(
        res.deactivated ? 'ประเภทนี้มีใบเบิกใช้งานอยู่ จึงเปลี่ยนเป็นปิดใช้งานแทน' : 'ลบประเภทการเบิกแล้ว',
        'success'
      );
      await refresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ลบไม่สำเร็จ', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiRequest('/api/master/categories', {
        method: 'POST',
        body: JSON.stringify({
          expense_type_code: catType,
          name: catName.trim(),
          gl_code: catGl.trim(),
          default_vat: catVat,
          max_amount: catMax ? parseFloat(catMax) : null,
          is_active: true,
        }),
      });
      setCatName('');
      setCatGl('');
      setCatVat(false);
      setCatMax('');
      onToast('เพิ่มหมวดหมู่ค่าใช้จ่ายเรียบร้อยแล้ว', 'success');
      await refresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'เพิ่มหมวดหมู่ไม่สำเร็จ', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCategory = async (id: string) => {
    setBusy(true);
    try {
      await apiRequest(`/api/master/categories/${id}`, { method: 'DELETE' });
      onToast('ลบหมวดหมู่แล้ว', 'success');
      await refresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ลบไม่สำเร็จ', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCostCenter = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiRequest('/api/master/cost-centers', {
        method: 'POST',
        body: JSON.stringify({
          code: ccCode.trim().toUpperCase(),
          name: ccName.trim(),
          budget_limit: ccBudget ? parseFloat(ccBudget) : null,
          is_active: true,
        }),
      });
      setCcCode('');
      setCcName('');
      setCcBudget('');
      onToast('บันทึกศูนย์ต้นทุน/โครงการเรียบร้อยแล้ว', 'success');
      await refresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCostCenter = async (code: string) => {
    setBusy(true);
    try {
      const res = await apiRequest<{ deactivated?: boolean }>(`/api/master/cost-centers/${code}`, {
        method: 'DELETE',
      });
      onToast(
        res.deactivated ? 'ศูนย์ต้นทุนนี้มีการใช้งานอยู่ จึงเปลี่ยนเป็นปิดใช้งานแทน' : 'ลบศูนย์ต้นทุนแล้ว',
        'success'
      );
      await refresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ลบไม่สำเร็จ', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiRequest('/api/master/settings', {
        method: 'PUT',
        body: JSON.stringify({
          company_name: companyName,
          company_tax_id: companyTaxId,
          receipt_required_min_amount: receiptMin,
          accounting_lock_date: lockDate,
        }),
      });
      onToast('บันทึกนโยบายและข้อมูลบริษัทเรียบร้อยแล้ว', 'success');
      await refresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiRequest('/api/master/users', {
        method: 'POST',
        body: JSON.stringify({
          employee_code: uCode,
          email: uEmail,
          name: uName,
          department: uDept,
          position: uPos,
          role: uRole,
          manager_id: uManager || null,
          password: uPassword,
        }),
      });
      setUCode('');
      setUEmail('');
      setUName('');
      setUDept('');
      setUPos('');
      setUPassword('');
      onToast('เพิ่มบัญชีพนักงานใหม่เรียบร้อยแล้ว', 'success');
      await refresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'เพิ่มพนักงานไม่สำเร็จ', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleUserActive = async (u: any) => {
    setBusy(true);
    try {
      await apiRequest(`/api/master/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: u.name,
          department: u.department,
          position: u.position,
          role: u.role,
          manager_id: u.manager_id || null,
          is_active: !u.is_active,
        }),
      });
      onToast(u.is_active ? 'ปิดการใช้งานบัญชีแล้ว' : 'เปิดใช้งานบัญชีแล้ว', 'success');
      await refresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'อัปเดตบัญชีไม่สำเร็จ', 'error');
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ key: AdminSection; label: string }> = [
    { key: 'types', label: 'ประเภทการเบิก' },
    { key: 'categories', label: 'หมวดหมู่และรหัส GL' },
    { key: 'cost_centers', label: 'ศูนย์ต้นทุน / โครงการ' },
    { key: 'users', label: 'พนักงานและสิทธิ์' },
    { key: 'policy', label: 'นโยบายและงวดบัญชี' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div className="card card-pad">
        <h1 style={{ margin: 0, fontSize: '17px', fontWeight: 700 }}>ศูนย์จัดการข้อมูลหลัก (Admin Master Data)</h1>
        <div style={{ fontSize: '13px', color: 'var(--ink-muted)', marginTop: 2 }}>
          กำหนดประเภทการเบิก หมวดหมู่ค่าใช้จ่ายพร้อมผังบัญชี GL ศูนย์ต้นทุน บัญชีพนักงาน และวันปิดงวดบัญชี
        </div>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '14px' }}>
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              className={`btn btn-sm ${section === t.key ? 'btn-primary' : ''}`}
              onClick={() => setSection(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {loading || !master ? (
        <div className="card card-pad" style={{ textAlign: 'center', color: 'var(--ink-muted)', padding: '36px' }}>
          กำลังโหลดข้อมูลหลัก...
        </div>
      ) : section === 'types' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <form onSubmit={handleSaveType} className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h2 className="card-title">เพิ่ม / แก้ไขประเภทการเบิก</h2>
            <div className="form-grid-2">
              <div className="field">
                <label className="label">รหัสประเภท (ภาษาอังกฤษตัวเล็ก) *</label>
                <input
                  className="input mono"
                  placeholder="เช่น training, medical, petty_cash"
                  value={typeCode}
                  onChange={(e) => setTypeCode(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label className="label">ชื่อประเภทการเบิก *</label>
                <input
                  className="input"
                  placeholder="เช่น ค่าฝึกอบรมและสัมมนา"
                  value={typeName}
                  onChange={(e) => setTypeName(e.target.value)}
                  required
                />
              </div>
              <div className="field" style={{ gridColumn: '1 / -1' }}>
                <label className="label">คำอธิบายสั้นๆ</label>
                <input
                  className="input"
                  placeholder="เช่น ค่าคอร์สเรียน ค่าสอบใบรับรอง หนังสือวิชาการ"
                  value={typeDesc}
                  onChange={(e) => setTypeDesc(e.target.value)}
                />
              </div>
            </div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: '13px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={typeDueDate}
                onChange={(e) => setTypeDueDate(e.target.checked)}
                style={{ accentColor: 'var(--accent)', width: 15, height: 15 }}
              />
              แสดงช่อง "กำหนดเคลียร์ใบเสร็จ" (สำหรับรายการประเภทเงินยืมทดรองจ่าย)
            </label>
            <div>
              <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
                <IconPlus size={14} />
                บันทึกประเภทการเบิก
              </button>
            </div>
          </form>

          <div className="card">
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>รหัส</th>
                    <th>ชื่อประเภท</th>
                    <th>คำอธิบาย</th>
                    <th>เคลียร์เงินยืม</th>
                    <th>สถานะ</th>
                    <th style={{ textAlign: 'right' }}>จัดการ</th>
                  </tr>
                </thead>
                <tbody>
                  {master.expense_types.map((t) => (
                    <tr key={t.code}>
                      <td className="mono" style={{ fontWeight: 600 }}>{t.code}</td>
                      <td style={{ fontWeight: 600 }}>{t.name}</td>
                      <td style={{ color: 'var(--ink-secondary)' }}>{t.description || '-'}</td>
                      <td>{t.requires_due_date ? 'ใช่' : '-'}</td>
                      <td>
                        <button type="button" className="btn btn-sm" onClick={() => handleToggleType(t)} disabled={busy}>
                          {t.is_active ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}
                        </button>
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-icon"
                          onClick={() => handleDeleteType(t.code)}
                          disabled={busy}
                          aria-label="ลบประเภท"
                        >
                          <IconTrash size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : section === 'categories' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <form onSubmit={handleSaveCategory} className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h2 className="card-title">เพิ่มหมวดหมู่ค่าใช้จ่ายและรหัสบัญชี (GL Code)</h2>
            <div className="form-grid-2">
              <div className="field">
                <label className="label">อยู่ภายใต้ประเภทการเบิก *</label>
                <select className="select" value={catType} onChange={(e) => setCatType(e.target.value)}>
                  {master.expense_types.map((t) => (
                    <option key={t.code} value={t.code}>
                      {t.name} ({t.code})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="label">ชื่อหมวดหมู่ค่าใช้จ่าย *</label>
                <input
                  className="input"
                  placeholder="เช่น ค่าที่พักต่างจังหวัด"
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label className="label">รหัสผังบัญชี (GL Account Code)</label>
                <input
                  className="input mono"
                  placeholder="เช่น 5210-01"
                  value={catGl}
                  onChange={(e) => setCatGl(e.target.value)}
                />
              </div>
              <div className="field">
                <label className="label">วงเงินแนะนำต่อใบเบิก (บาท, ไม่บังคับ)</label>
                <input
                  type="number"
                  min="0"
                  className="input mono"
                  placeholder="เช่น 5000"
                  value={catMax}
                  onChange={(e) => setCatMax(e.target.value)}
                />
              </div>
            </div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: '13px', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={catVat}
                onChange={(e) => setCatVat(e.target.checked)}
                style={{ accentColor: 'var(--accent)', width: 15, height: 15 }}
              />
              ค่าเริ่มต้นมีภาษีมูลค่าเพิ่ม (VAT 7%)
            </label>
            <div>
              <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
                <IconPlus size={14} />
                เพิ่มหมวดหมู่
              </button>
            </div>
          </form>

          <div className="card">
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>ประเภท</th>
                    <th>ชื่อหมวดหมู่</th>
                    <th>รหัส GL</th>
                    <th>VAT เริ่มต้น</th>
                    <th style={{ textAlign: 'right' }}>วงเงินแนะนำ</th>
                    <th style={{ textAlign: 'right' }}>ลบ</th>
                  </tr>
                </thead>
                <tbody>
                  {master.categories.map((c) => (
                    <tr key={c.id}>
                      <td className="mono" style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                        {c.expense_type_code}
                      </td>
                      <td style={{ fontWeight: 600 }}>{c.name}</td>
                      <td className="mono">{c.gl_code || '-'}</td>
                      <td>{c.default_vat ? 'VAT 7%' : '-'}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>
                        {c.max_amount ? formatTHB(c.max_amount) : '-'}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-icon"
                          onClick={() => handleDeleteCategory(c.id)}
                          disabled={busy}
                          aria-label="ลบหมวดหมู่"
                        >
                          <IconTrash size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : section === 'cost_centers' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <form onSubmit={handleSaveCostCenter} className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h2 className="card-title">เพิ่ม / แก้ไขศูนย์ต้นทุนหรือโครงการ</h2>
            <div className="form-grid-2">
              <div className="field">
                <label className="label">รหัสศูนย์ต้นทุน / โครงการ *</label>
                <input
                  className="input mono"
                  placeholder="เช่น PRJ-2026-A"
                  value={ccCode}
                  onChange={(e) => setCcCode(e.target.value.toUpperCase())}
                  required
                />
              </div>
              <div className="field">
                <label className="label">ชื่อศูนย์ต้นทุน / โครงการ *</label>
                <input
                  className="input"
                  placeholder="เช่น โครงการติดตั้งระบบลูกค้ารายใหญ่"
                  value={ccName}
                  onChange={(e) => setCcName(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label className="label">งบประมาณต่อเดือน (บาท, ไม่บังคับ)</label>
                <input
                  type="number"
                  min="0"
                  className="input mono"
                  placeholder="เช่น 100000"
                  value={ccBudget}
                  onChange={(e) => setCcBudget(e.target.value)}
                />
              </div>
            </div>
            <div>
              <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
                <IconPlus size={14} />
                บันทึกศูนย์ต้นทุน
              </button>
            </div>
          </form>

          <div className="card">
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>รหัส</th>
                    <th>ชื่อศูนย์ต้นทุน / โครงการ</th>
                    <th style={{ textAlign: 'right' }}>งบประมาณ/เดือน</th>
                    <th>สถานะ</th>
                    <th style={{ textAlign: 'right' }}>จัดการ</th>
                  </tr>
                </thead>
                <tbody>
                  {master.cost_centers.map((cc) => (
                    <tr key={cc.code}>
                      <td className="mono" style={{ fontWeight: 600 }}>{cc.code}</td>
                      <td style={{ fontWeight: 600 }}>{cc.name}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>
                        {cc.budget_limit ? `${formatTHB(cc.budget_limit)} บาท` : '-'}
                      </td>
                      <td>{cc.is_active ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}</td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-icon"
                          onClick={() => handleDeleteCostCenter(cc.code)}
                          disabled={busy}
                          aria-label="ลบศูนย์ต้นทุน"
                        >
                          <IconTrash size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : section === 'users' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <form onSubmit={handleCreateUser} className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h2 className="card-title">เพิ่มบัญชีผู้ใช้งานใหม่</h2>
            <div className="form-grid-2">
              <div className="field">
                <label className="label">รหัสพนักงาน *</label>
                <input className="input mono" placeholder="EMP-060" value={uCode} onChange={(e) => setUCode(e.target.value)} required />
              </div>
              <div className="field">
                <label className="label">อีเมลองค์กร *</label>
                <input type="email" className="input" placeholder="name@company.co.th" value={uEmail} onChange={(e) => setUEmail(e.target.value)} required />
              </div>
              <div className="field">
                <label className="label">ชื่อ-นามสกุล *</label>
                <input className="input" value={uName} onChange={(e) => setUName(e.target.value)} required />
              </div>
              <div className="field">
                <label className="label">แผนก *</label>
                <input className="input" value={uDept} onChange={(e) => setUDept(e.target.value)} required />
              </div>
              <div className="field">
                <label className="label">ตำแหน่ง *</label>
                <input className="input" value={uPos} onChange={(e) => setUPos(e.target.value)} required />
              </div>
              <div className="field">
                <label className="label">บทบาทสิทธิ์ *</label>
                <select className="select" value={uRole} onChange={(e) => setURole(e.target.value as UserRole)}>
                  <option value="employee">พนักงาน</option>
                  <option value="manager">หัวหน้างาน</option>
                  <option value="accounting">ฝ่ายบัญชี</option>
                  <option value="admin">ผู้ดูแลระบบ</option>
                </select>
              </div>
              <div className="field">
                <label className="label">หัวหน้าผู้อนุมัติ</label>
                <select className="select" value={uManager} onChange={(e) => setUManager(e.target.value)}>
                  <option value="">ไม่ระบุ</option>
                  {users
                    .filter((u) => u.role === 'manager' || u.role === 'admin')
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} ({ROLE_LABELS[m.role as UserRole]})
                      </option>
                    ))}
                </select>
              </div>
              <div className="field">
                <label className="label">รหัสผ่านเริ่มต้น (อย่างน้อย 8 ตัวอักษร) *</label>
                <input type="password" minLength={8} className="input" value={uPassword} onChange={(e) => setUPassword(e.target.value)} required />
              </div>
            </div>
            <div>
              <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
                <IconPlus size={14} />
                สร้างบัญชีพนักงาน
              </button>
            </div>
          </form>

          <div className="card">
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>รหัส</th>
                    <th>ชื่อ / อีเมล</th>
                    <th>แผนก</th>
                    <th>บทบาท</th>
                    <th>หัวหน้า</th>
                    <th>สถานะ</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="mono" style={{ fontWeight: 600 }}>{u.employee_code}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{u.name}</div>
                        <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>{u.email}</div>
                      </td>
                      <td>{u.department}</td>
                      <td>{ROLE_LABELS[u.role as UserRole] || u.role}</td>
                      <td>{u.manager_name || '-'}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => handleToggleUserActive(u)}
                          disabled={busy}
                        >
                          {u.is_active ? 'ใช้งานอยู่' : 'ระงับบัญชี'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSavePolicy} className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: '14px', maxWidth: 680 }}>
          <h2 className="card-title">นโยบายบริษัทและการปิดงวดบัญชี</h2>
          <div className="form-grid-2">
            <div className="field" style={{ gridColumn: '1 / -1' }}>
              <label className="label">ชื่อบริษัท (แสดงในหัวเอกสารและใบสำคัญเบิกจ่าย)</label>
              <input className="input" value={companyName} onChange={(e) => setCompanyName(e.target.value)} required />
            </div>
            <div className="field">
              <label className="label">เลขประจำตัวผู้เสียภาษี 13 หลัก</label>
              <input className="input mono" value={companyTaxId} onChange={(e) => setCompanyTaxId(e.target.value)} />
            </div>
            <div className="field">
              <label className="label">ยอดขั้นต่ำที่แนะนำให้แนบใบเสร็จ (บาท)</label>
              <input type="number" className="input mono" value={receiptMin} onChange={(e) => setReceiptMin(e.target.value)} />
            </div>
            <div className="field" style={{ gridColumn: '1 / -1' }}>
              <label className="label">วันที่ปิดงวดบัญชี (Accounting Period Lock Date)</label>
              <input type="date" className="input mono" value={lockDate} onChange={(e) => setLockDate(e.target.value)} />
              <span style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                หากกำหนดวันที่ไว้ พนักงานจะไม่สามารถสร้างใบเบิกย้อนหลังที่มีวันที่เกิดค่าใช้จ่ายน้อยกว่าหรือเท่ากับวันที่ปิดงวดได้
              </span>
            </div>
          </div>
          <div>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              บันทึกการตั้งค่าบริษัท
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
