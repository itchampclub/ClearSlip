import React, { useEffect, useRef, useState } from 'react';
import type { ExpenseClaim, ExpenseItem, ExpenseType, MasterData } from '../types';
import {
  COST_CENTERS,
  EXPENSE_CATEGORIES,
  EXPENSE_TYPE_LABELS,
  formatBytes,
  formatTHB,
  todayISO,
} from '../lib/format';
import { apiRequest } from '../lib/api';
import {
  IconAlert,
  IconBriefcase,
  IconCheck,
  IconPaperclip,
  IconPlus,
  IconScan,
  IconTrash,
  IconTravel,
  IconUpload,
  IconWallet,
  IconX,
} from './Icons';

interface OcrData {
  merchant: string;
  date: string;
  receipt_no: string;
  vat_included: boolean;
  total_amount: number;
  suggested_title: string;
  suggested_type: string;
  items: Array<{ description: string; quantity: number; unit_price: number }>;
  sum_mismatch: boolean;
}

async function compressImageForOcr(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.size <= 350 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const maxDim = 1400;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.85)
    );
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

interface Props {
  open: boolean;
  previewOnly: boolean;
  master: MasterData | null;
  editingClaim?: { claim: ExpenseClaim; items: ExpenseItem[] } | null;
  onClose: () => void;
  onSaved: (claimId: string, submitted: boolean) => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

const emptyItem = (date: string, category: string): ExpenseItem => ({
  item_date: date,
  category,
  description: '',
  merchant: '',
  quantity: 1,
  unit_price: 0,
  amount: 0,
  vat_included: false,
  receipt_no: '',
});

export function ClaimFormModal({ open, previewOnly, master, editingClaim, onClose, onSaved, onToast }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const dynamicTypes =
    master && master.expense_types.length > 0
      ? master.expense_types
      : [
          { code: 'travel', name: EXPENSE_TYPE_LABELS.travel, description: 'น้ำมัน ทางด่วน ที่พัก ตั๋วเดินทาง', requires_due_date: 0, is_active: 1, sort_order: 1 },
          { code: 'general', name: EXPENSE_TYPE_LABELS.general, description: 'อุปกรณ์สำนักงาน ซอฟต์แวร์ รับรอง', requires_due_date: 0, is_active: 1, sort_order: 2 },
          { code: 'advance', name: EXPENSE_TYPE_LABELS.advance, description: 'สำรองจ่ายล่วงหน้าก่อนเกิดรายการ', requires_due_date: 1, is_active: 1, sort_order: 3 },
        ];

  const getCategoriesForType = (code: string) => {
    if (master && master.categories.length > 0) {
      const list = master.categories.filter((c) => c.expense_type_code === code);
      if (list.length > 0) return list.map((c) => c.name);
    }
    return EXPENSE_CATEGORIES[code] || ['ค่าใช้จ่ายทั่วไป'];
  };

  const dynamicCostCenters =
    master && master.cost_centers.length > 0
      ? master.cost_centers.map((cc) => ({ code: cc.code, label: `${cc.code} — ${cc.name}` }))
      : COST_CENTERS;

  const [expenseType, setExpenseType] = useState<ExpenseType>('travel');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(EXPENSE_CATEGORIES.travel[0]);
  const [costCenter, setCostCenter] = useState(COST_CENTERS[0].code);
  const [incurredDate, setIncurredDate] = useState(todayISO());
  const [advanceDueDate, setAdvanceDueDate] = useState('');
  const [description, setDescription] = useState('');
  const [items, setItems] = useState<ExpenseItem[]>([emptyItem(todayISO(), 'ค่าเดินทาง')]);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [ocrLoadingIdx, setOcrLoadingIdx] = useState<number | null>(null);
  const [ocrPreview, setOcrPreview] = useState<{ fileName: string; data: OcrData } | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      if (editingClaim) {
        const { claim, items: existingItems } = editingClaim;
        setExpenseType(claim.expense_type);
        setTitle(claim.title);
        setCategory(claim.category);
        setCostCenter(claim.cost_center);
        setIncurredDate(claim.incurred_date);
        setAdvanceDueDate(claim.advance_due_date || '');
        setDescription(claim.description || '');
        setItems(
          existingItems.length > 0
            ? existingItems.map((it) => ({
                ...it,
                vat_included: Boolean(it.vat_included),
              }))
            : [emptyItem(claim.incurred_date, claim.category)]
        );
      } else {
        const t = todayISO();
        setExpenseType('travel');
        setTitle('');
        setCategory(EXPENSE_CATEGORIES.travel[0]);
        setCostCenter(COST_CENTERS[0].code);
        setIncurredDate(t);
        setAdvanceDueDate('');
        setDescription('');
        setItems([emptyItem(t, 'ค่าน้ำมัน / ค่าโดยสาร')]);
      }
      setPendingFiles([]);
      setOcrPreview(null);
      setOcrLoadingIdx(null);
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, editingClaim]);

  const handleTypeChange = (next: ExpenseType) => {
    setExpenseType(next);
    const cats = getCategoriesForType(next);
    setCategory(cats[0] || '');
  };

  const selectedTypeObj = dynamicTypes.find((t) => t.code === expenseType);
  const requiresDueDate = Boolean(selectedTypeObj?.requires_due_date) || expenseType === 'advance';

  const updateItem = (idx: number, patch: Partial<ExpenseItem>) => {
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        const merged = { ...it, ...patch };
        merged.amount = Math.round(Number(merged.quantity || 0) * Number(merged.unit_price || 0) * 100) / 100;
        return merged;
      })
    );
  };

  const addItem = () => {
    setItems((prev) => [...prev, emptyItem(incurredDate, category)]);
  };

  const removeItem = (idx: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const totalAmount = items.reduce((sum, it) => sum + Number(it.quantity || 0) * Number(it.unit_price || 0), 0);

  const handleFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    const valid = selected.filter((f) => {
      if (f.size > 10 * 1024 * 1024) {
        onToast(`ไฟล์ ${f.name} มีขนาดเกิน 10 MB`, 'error');
        return false;
      }
      return true;
    });
    setPendingFiles((prev) => [...prev, ...valid]);
    e.target.value = '';
  };

  const handleRunOcr = async (file: File, idx: number) => {
    setOcrLoadingIdx(idx);
    setOcrPreview(null);
    try {
      const optimized = await compressImageForOcr(file);
      const fd = new FormData();
      fd.append('file', optimized);
      const res = await apiRequest<{ data: OcrData }>('/api/ocr/receipt', {
        method: 'POST',
        body: fd,
      });
      setOcrPreview({ fileName: file.name, data: res.data });
      onToast('อ่านข้อมูลจากรูปสลิป/ใบเสร็จเรียบร้อย กรุณาตรวจสอบก่อนกดนำเข้าฟอร์ม', 'success');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ไม่สามารถอ่านข้อมูลจากรูปภาพได้', 'error');
    } finally {
      setOcrLoadingIdx(null);
    }
  };

  const handleApplyOcr = () => {
    if (!ocrPreview) return;
    const d = ocrPreview.data;

    if (!title.trim() && d.suggested_title) {
      setTitle(d.suggested_title);
    }
    if (d.date) {
      setIncurredDate(d.date);
    }

    const mappedItems: ExpenseItem[] = d.items.map((it) => ({
      item_date: d.date || incurredDate,
      category,
      description: it.description,
      merchant: d.merchant,
      quantity: it.quantity || 1,
      unit_price: it.unit_price,
      amount: Math.round((it.quantity || 1) * it.unit_price * 100) / 100,
      vat_included: d.vat_included,
      receipt_no: d.receipt_no,
    }));

    if (mappedItems.length > 0) {
      setItems((prev) => {
        const isOnlyBlankDefault =
          prev.length === 1 && !prev[0].description.trim() && Number(prev[0].unit_price || 0) === 0;
        return isOnlyBlankDefault ? mappedItems : [...prev, ...mappedItems];
      });
    }

    onToast(`นำข้อมูลจาก ${ocrPreview.fileName} กรอกลงฟอร์มเรียบร้อยแล้ว`, 'success');
    setOcrPreview(null);
  };

  const handleSubmit = async (submitForApproval: boolean) => {
    if (title.trim().length < 3) {
      onToast('กรุณากรอกหัวข้อใบเบิกอย่างน้อย 3 ตัวอักษร', 'error');
      return;
    }
    const invalidItem = items.find((it) => !it.description.trim() || Number(it.unit_price) <= 0 || Number(it.quantity) <= 0);
    if (invalidItem) {
      onToast('กรุณากรอกรายละเอียดและจำนวนเงินของทุกรายการย่อยให้ครบถ้วน', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        expense_type: expenseType,
        category,
        cost_center: costCenter,
        description: description.trim(),
        incurred_date: incurredDate,
        advance_due_date: requiresDueDate && advanceDueDate ? advanceDueDate : null,
        submit: submitForApproval,
        items: items.map((it) => ({
          item_date: it.item_date || incurredDate,
          category: it.category.trim() || category,
          description: it.description.trim(),
          merchant: it.merchant.trim(),
          quantity: Number(it.quantity),
          unit_price: Number(it.unit_price),
          vat_included: Boolean(it.vat_included),
          receipt_no: it.receipt_no.trim(),
        })),
      };

      let claimId: string;
      if (editingClaim) {
        await apiRequest(`/api/claims/${editingClaim.claim.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        claimId = editingClaim.claim.id;
      } else {
        const res = await apiRequest<{ id: string }>('/api/claims', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        claimId = res.id;
      }

      // Upload attached receipts to private R2 bucket
      for (const file of pendingFiles) {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('purpose', 'receipt');
        await apiRequest(`/api/claims/${claimId}/attachments`, {
          method: 'POST',
          body: fd,
        });
      }

      onToast(
        submitForApproval ? 'ส่งใบเบิกค่าใช้จ่ายเข้าสู่ระบบอนุมัติแล้ว' : 'บันทึกแบบร่างใบเบิกเรียบร้อยแล้ว',
        'success'
      );
      onSaved(claimId, submitForApproval);
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ไม่สามารถบันทึกใบเบิกได้', 'error');
    } finally {
      setSaving(false);
    }
  };

  const typeOptions = dynamicTypes.map((t) => ({
    value: t.code,
    label: t.name,
    desc: t.description || '',
    icon:
      t.code === 'travel' ? (
        <IconTravel size={18} />
      ) : t.code === 'advance' || t.requires_due_date ? (
        <IconWallet size={18} />
      ) : (
        <IconBriefcase size={18} />
      ),
  }));

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog dialog-lg"
      aria-labelledby="claim-form-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!saving) onClose();
      }}
    >
      <div className="dialog-header">
        <div style={{ minWidth: 0 }}>
          <h1 id="claim-form-title" style={{ fontSize: '16px', fontWeight: 600, margin: 0 }}>
            {editingClaim ? `แก้ไขใบเบิก ${editingClaim.claim.claim_no}` : 'สร้างใบเบิกค่าใช้จ่ายใหม่'}
          </h1>
          <div style={{ fontSize: '12px', color: 'var(--ink-muted)', marginTop: 2 }}>
            กรอกรายละเอียด แนบใบเสร็จ และส่งให้หัวหน้างานอนุมัติได้ทันที
          </div>
        </div>
        <button
          type="button"
          className="btn btn-icon btn-sm"
          style={{ flexShrink: 0 }}
          onClick={() => !saving && onClose()}
          aria-label="ปิดหน้าต่าง"
        >
          <IconX size={16} />
        </button>
      </div>

      <div style={{ padding: '20px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '18px' }}>
        {/* Step 1: Expense Type Selector */}
        <div className="field">
          <span className="label">ประเภทการเบิก</span>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
              gap: '10px',
            }}
          >
            {typeOptions.map((opt) => {
              const active = expenseType === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleTypeChange(opt.value)}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '10px',
                    padding: '12px',
                    borderRadius: '10px',
                    border: active ? '1.5px solid var(--accent)' : '1px solid var(--border)',
                    background: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
                    color: active ? 'var(--accent)' : 'var(--ink)',
                    textAlign: 'left',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ marginTop: 2, flexShrink: 0 }}>{opt.icon}</div>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '13.5px' }}>{opt.label}</div>
                    <div style={{ fontSize: '11.5px', color: 'var(--ink-muted)', marginTop: 2 }}>{opt.desc}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 2: Claim Header Info */}
        <div className="form-grid-2">
          <div className="field" style={{ gridColumn: '1 / -1' }}>
            <label className="label" htmlFor="claim-title-input">
              หัวข้อใบเบิกค่าใช้จ่าย *
            </label>
            <input
              id="claim-title-input"
              className="input"
              placeholder="เช่น ค่าเดินทางพบลูกค้านิคมอมตะซิตี้ หรือ เงินยืมล่วงหน้างานสัมมนา"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              autoFocus
            />
          </div>

          <div className="field">
            <label className="label" htmlFor="claim-cat">
              หมวดหมู่ค่าใช้จ่าย
            </label>
            <select
              id="claim-cat"
              className="select"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {getCategoriesForType(expenseType).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label className="label" htmlFor="claim-cc">
              ศูนย์ต้นทุน / โครงการ
            </label>
            <select
              id="claim-cc"
              className="select"
              value={costCenter}
              onChange={(e) => setCostCenter(e.target.value)}
            >
              {dynamicCostCenters.map((cc) => (
                <option key={cc.code} value={cc.code}>
                  {cc.label}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label className="label" htmlFor="claim-date">
              {requiresDueDate ? 'วันที่เริ่มใช้งานเงินยืม *' : 'วันที่เกิดค่าใช้จ่าย *'}
            </label>
            <input
              id="claim-date"
              type="date"
              className="input mono"
              value={incurredDate}
              onChange={(e) => setIncurredDate(e.target.value)}
            />
          </div>

          {requiresDueDate && (
            <div className="field">
              <label className="label" htmlFor="advance-due">
                กำหนดเคลียร์ใบเสร็จเงินยืม
              </label>
              <input
                id="advance-due"
                type="date"
                className="input mono"
                value={advanceDueDate}
                onChange={(e) => setAdvanceDueDate(e.target.value)}
              />
            </div>
          )}
        </div>

        <div className="field">
          <label className="label" htmlFor="claim-desc">
            รายละเอียดเพิ่มเติม / วัตถุประสงค์
          </label>
          <textarea
            id="claim-desc"
            className="textarea"
            rows={2}
            placeholder="ระบุชื่อลูกค้า สถานที่ หรือเหตุผลประกอบการพิจารณา"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        {/* Step 3: Line Items */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="label">รายการย่อย ({items.length} รายการ) *</span>
            <button type="button" className="btn btn-sm" onClick={addItem}>
              <IconPlus size={14} />
              เพิ่มรายการย่อย
            </button>
          </div>

          {items.map((it, idx) => (
            <div
              key={idx}
              style={{
                border: '1px solid var(--border)',
                borderRadius: '10px',
                padding: '12px',
                background: 'var(--bg-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span className="mono" style={{ fontSize: '12px', fontWeight: 600, color: 'var(--ink-muted)' }}>
                  รายการที่ {idx + 1}
                </span>
                {items.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => removeItem(idx)}
                    style={{ color: 'var(--danger)' }}
                  >
                    <IconTrash size={14} />
                    ลบ
                  </button>
                )}
              </div>

              <div className="item-fields-grid">
                <div className="field span-full">
                  <label className="label">รายละเอียดรายการ *</label>
                  <input
                    className="input"
                    placeholder="เช่น ค่าน้ำมัน Gasohol 95, ค่าทางด่วน M-Flow"
                    value={it.description}
                    onChange={(e) => updateItem(idx, { description: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label className="label">วันที่</label>
                  <input
                    type="date"
                    className="input mono"
                    value={it.item_date}
                    onChange={(e) => updateItem(idx, { item_date: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label className="label">ร้านค้า / ผู้ให้บริการ</label>
                  <input
                    className="input"
                    placeholder="เช่น PTT, Grab, OfficeMate"
                    value={it.merchant}
                    onChange={(e) => updateItem(idx, { merchant: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label className="label">เลขที่ใบเสร็จ</label>
                  <input
                    className="input mono"
                    placeholder="INV-xxxx"
                    value={it.receipt_no}
                    onChange={(e) => updateItem(idx, { receipt_no: e.target.value })}
                  />
                </div>
                <div className="item-qty-price-row">
                  <div className="field">
                    <label className="label">จำนวน</label>
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      className="input mono"
                      value={it.quantity}
                      onChange={(e) => updateItem(idx, { quantity: parseFloat(e.target.value) || 0 })}
                    />
                  </div>
                  <div className="field">
                    <label className="label">ราคาต่อหน่วย (บาท) *</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      className="input mono"
                      value={it.unit_price || ''}
                      placeholder="0.00"
                      onChange={(e) => updateItem(idx, { unit_price: parseFloat(e.target.value) || 0 })}
                    />
                  </div>
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingTop: '4px',
                  flexWrap: 'wrap',
                  gap: '8px',
                }}
              >
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontSize: '12.5px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(it.vat_included)}
                    onChange={(e) => updateItem(idx, { vat_included: e.target.checked })}
                    style={{ accentColor: 'var(--accent)', width: 15, height: 15 }}
                  />
                  มีใบกำกับภาษี (รวม VAT 7%)
                </label>
                <div style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
                  ยอดรายการ:{' '}
                  <strong className="mono" style={{ color: 'var(--ink)' }}>
                    {formatTHB(Number(it.quantity || 0) * Number(it.unit_price || 0))} บาท
                  </strong>
                </div>
              </div>
            </div>
          ))}
        </div>

        {!previewOnly && <div className="field">
          <span className="label">แนบรูปใบเสร็จ / เอกสารประกอบ (JPG, PNG, WebP, PDF สูงสุด 10 MB)</span>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            multiple
            onChange={handleFilesSelected}
            style={{ display: 'none' }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            style={{
              border: '1.5px dashed var(--border-strong)',
              borderRadius: '10px',
              padding: '18px',
              background: 'var(--bg-subtle)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '6px',
              cursor: 'pointer',
              color: 'var(--ink-secondary)',
            }}
          >
            <IconUpload size={20} />
            <span style={{ fontWeight: 600, fontSize: '13.5px', color: 'var(--ink)' }}>
              ถ่ายรูปใบเสร็จ หรือเลือกไฟล์จากอุปกรณ์
            </span>
            <span style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
              ไฟล์จะถูกตรวจสอบลายเซ็นดิจิทัลและจัดเก็บแบบส่วนตัวบน Cloudflare R2
            </span>
          </button>

          {pendingFiles.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '8px' }}>
              {pendingFiles.map((f, i) => {
                const isImage = f.type.startsWith('image/');
                const scanning = ocrLoadingIdx === i;
                return (
                  <div
                    key={`${f.name}-${i}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      border: '1px solid var(--border)',
                      background: 'var(--bg-surface)',
                      fontSize: '13px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: '1 1 180px' }}>
                      <IconPaperclip size={15} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {f.name}
                      </span>
                      <span className="mono" style={{ fontSize: '11.5px', color: 'var(--ink-muted)', flexShrink: 0 }}>
                        ({formatBytes(f.size)})
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                      {isImage && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{
                            borderColor: 'var(--accent-border)',
                            color: 'var(--accent)',
                            background: 'var(--accent-soft)',
                          }}
                          disabled={ocrLoadingIdx !== null || saving}
                          onClick={() => handleRunOcr(f, i)}
                        >
                          <IconScan size={14} />
                          {scanning ? 'กำลังอ่านสลิป...' : 'อ่านสลิป (OCR)'}
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setPendingFiles((prev) => prev.filter((_, idx) => idx !== i))}
                        aria-label="ลบไฟล์"
                      >
                        <IconX size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}

              {ocrPreview && (
                <div
                  style={{
                    border: '1.5px solid var(--accent-border)',
                    background: 'var(--accent-soft)',
                    borderRadius: '10px',
                    padding: '13px 14px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: '13.5px', color: 'var(--accent)' }}>
                      <IconScan size={16} />
                      ผลอ่านข้อมูลจาก {ocrPreview.fileName}
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setOcrPreview(null)}
                      aria-label="ปิดผล OCR"
                    >
                      <IconX size={14} />
                    </button>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                      gap: '8px',
                      fontSize: '12.5px',
                      background: 'var(--bg-surface)',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <div>
                      <div style={{ color: 'var(--ink-muted)', fontSize: '11.5px' }}>ร้านค้า / ผู้รับเงิน</div>
                      <div style={{ fontWeight: 600 }}>{ocrPreview.data.merchant || '-'}</div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--ink-muted)', fontSize: '11.5px' }}>วันที่</div>
                      <div className="mono" style={{ fontWeight: 600 }}>{ocrPreview.data.date || '-'}</div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--ink-muted)', fontSize: '11.5px' }}>เลขที่ใบเสร็จ</div>
                      <div className="mono" style={{ fontWeight: 600 }}>{ocrPreview.data.receipt_no || '-'}</div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--ink-muted)', fontSize: '11.5px' }}>ยอดรวมที่อ่านได้</div>
                      <div className="mono" style={{ fontWeight: 700, color: 'var(--accent)' }}>
                        {formatTHB(ocrPreview.data.total_amount)} บาท {ocrPreview.data.vat_included ? '(รวม VAT)' : ''}
                      </div>
                    </div>
                  </div>

                  {ocrPreview.data.items.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '12.5px' }}>
                      <div style={{ fontWeight: 600, color: 'var(--ink-secondary)' }}>
                        รายการย่อยที่พบ ({ocrPreview.data.items.length} รายการ):
                      </div>
                      {ocrPreview.data.items.map((it, idx) => (
                        <div
                          key={idx}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            gap: 8,
                            padding: '5px 8px',
                            background: 'var(--bg-surface)',
                            borderRadius: '6px',
                            border: '1px solid var(--border)',
                          }}
                        >
                          <span>
                            {it.description} <span style={{ color: 'var(--ink-muted)' }}>x{it.quantity}</span>
                          </span>
                          <span className="mono" style={{ fontWeight: 600 }}>
                            {formatTHB(it.quantity * it.unit_price)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {ocrPreview.data.sum_mismatch && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        fontSize: '12px',
                        color: 'var(--status-pending-ink)',
                      }}
                    >
                      <IconAlert size={14} />
                      ผลรวมรายการย่อยต่างจากยอดสุทธิบนสลิป กรุณาตรวจสอบตัวเลขหลังนำเข้าฟอร์ม
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button type="button" className="btn btn-primary btn-sm" onClick={handleApplyOcr}>
                      <IconCheck size={14} />
                      นำข้อมูลกรอกลงฟอร์ม
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => setOcrPreview(null)}>
                      ไม่ใช้ผล OCR
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>}
      </div>

      {/* Footer Summary & Actions */}
      <div
        style={{
          padding: '14px 20px',
          borderTop: '1px solid var(--border)',
          background: 'var(--bg-surface)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>ยอดเบิกรวมสุทธิ</div>
          <div className="mono" style={{ fontSize: '20px', fontWeight: 700, color: 'var(--accent)' }}>
            {formatTHB(totalAmount)} <span style={{ fontSize: '13px', fontWeight: 500 }}>บาท</span>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {previewOnly && <span>ลองกรอกด้วยข้อมูลสมมติ ระบบจะไม่บันทึกข้อมูล</span>}
          <button
            type="button"
            className="btn"
            disabled={saving || previewOnly}
            onClick={() => handleSubmit(false)}
          >
            บันทึกแบบร่าง
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={saving || previewOnly}
            onClick={() => handleSubmit(true)}
          >
            {saving ? 'กำลังบันทึก...' : 'ส่งขออนุมัติ'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
