import React, { useEffect, useRef, useState } from 'react';
import type { Attachment, AuditLog, AuthUser, ExpenseClaim, ExpenseItem, PaymentMethod } from '../types';
import { apiRequest } from '../lib/api';
import {
  formatBytes,
  formatThaiDate,
  formatThaiDateTime,
  formatTHB,
  PAYMENT_METHOD_LABELS,
  ROLE_LABELS,
  STATUS_LABELS,
  todayISO,
} from '../lib/format';
import { ExpenseTypeTag, StatusBadge } from '../components/StatusBadge';
import { ReceiptLightbox } from '../components/ReceiptLightbox';
import {
  IconAlert,
  IconArrowLeft,
  IconCheck,
  IconEdit,
  IconEye,
  IconFilePdf,
  IconPaperclip,
  IconPrinter,
  IconTrash,
  IconUpload,
  IconX,
} from '../components/Icons';

interface Props {
  claimId: string;
  user: AuthUser;
  refreshKey: number;
  onBack: () => void;
  onEditClaim: (claim: ExpenseClaim, items: ExpenseItem[]) => void;
  onChanged: () => void;
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

const AUDIT_ACTION_LABELS: Record<string, string> = {
  create_draft: 'สร้างแบบร่างใบเบิก',
  update_draft: 'แก้ไขแบบร่างใบเบิก',
  submit_claim: 'ส่งใบเบิกขออนุมัติ',
  resubmit_claim: 'แก้ไขและส่งใบเบิกใหม่',
  manager_approve: 'หัวหน้างานอนุมัติ',
  manager_request_revision: 'หัวหน้างานขอข้อมูลเพิ่มเติม',
  manager_reject: 'หัวหน้างานไม่อนุมัติ',
  accounting_queue_payment: 'ฝ่ายบัญชีตรวจสอบและตั้งรอจ่าย',
  accounting_return_revision: 'ฝ่ายบัญชีส่งกลับแก้ไขเอกสาร',
  record_payment: 'ฝ่ายบัญชีบันทึกการจ่ายเงิน',
  upload_receipt: 'แนบเอกสารใบเสร็จ',
  upload_payment_slip: 'แนบสลิปการโอนเงิน',
};

export function ClaimDetailPage({
  claimId,
  user,
  refreshKey,
  onBack,
  onEditClaim,
  onChanged,
  onToast,
}: Props) {
  const [claim, setClaim] = useState<ExpenseClaim | null>(null);
  const [items, setItems] = useState<ExpenseItem[]>([]);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [lightboxAtt, setLightboxAtt] = useState<Attachment | null>(null);

  // Manager controls
  const [mgrNote, setMgrNote] = useState('');

  // Accounting controls
  const [accNote, setAccNote] = useState('');
  const [whtAmount, setWhtAmount] = useState('0');
  const [payDate, setPayDate] = useState(todayISO());
  const [payMethod, setPayMethod] = useState<PaymentMethod>('bank_transfer');
  const [payRef, setPayRef] = useState('');
  const [slipFile, setSlipFile] = useState<File | null>(null);

  const receiptUploadRef = useRef<HTMLInputElement>(null);
  const slipUploadRef = useRef<HTMLInputElement>(null);

  const loadDetail = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        claim: ExpenseClaim;
        items: ExpenseItem[];
        attachments: Attachment[];
        audit_logs: AuditLog[];
      }>(`/api/claims/${claimId}`);
      setClaim(res.claim);
      setItems(res.items);
      setAttachments(res.attachments);
      setAuditLogs(res.audit_logs);
      setWhtAmount(String(res.claim.wht_amount || 0));
      setAccNote(res.claim.accounting_note || '');
      if (res.claim.payment_method) setPayMethod(res.claim.payment_method);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ไม่พบข้อมูลใบเบิก', 'error');
      onBack();
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetail();
  }, [claimId, refreshKey]);

  const handleUploadAttachment = async (file: File, purpose: 'receipt' | 'payment_slip') => {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('purpose', purpose);
      await apiRequest(`/api/claims/${claimId}/attachments`, { method: 'POST', body: fd });
      onToast('อัปโหลดเอกสารเรียบร้อยแล้ว', 'success');
      await loadDetail();
      onChanged();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'อัปโหลดเอกสารไม่สำเร็จ', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAttachment = async (attId: string) => {
    setBusy(true);
    try {
      await apiRequest(`/api/attachments/${attId}`, { method: 'DELETE' });
      onToast('ลบไฟล์เอกสารแล้ว', 'success');
      await loadDetail();
      onChanged();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ลบไฟล์ไม่สำเร็จ', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteClaim = async () => {
    if (!window.confirm('ยืนยันการลบใบเบิกนี้ถาวร?')) return;
    setBusy(true);
    try {
      await apiRequest(`/api/claims/${claimId}`, { method: 'DELETE' });
      onToast('ลบใบเบิกเรียบร้อยแล้ว', 'success');
      onChanged();
      onBack();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ลบใบเบิกไม่สำเร็จ', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleManagerDecision = async (action: 'approve' | 'request_revision' | 'reject') => {
    if ((action === 'reject' || action === 'request_revision') && mgrNote.trim().length < 3) {
      onToast('กรุณาระบุเหตุผลประกอบอย่างน้อย 3 ตัวอักษร', 'error');
      return;
    }
    setBusy(true);
    try {
      await apiRequest(`/api/claims/${claimId}/decision`, {
        method: 'POST',
        body: JSON.stringify({ action, note: mgrNote.trim() }),
      });
      const msg =
        action === 'approve'
          ? 'อนุมัติรายการเบิกเรียบร้อยแล้ว'
          : action === 'request_revision'
            ? 'ส่งกลับให้พนักงานแก้ไขข้อมูลแล้ว'
            : 'บันทึกไม่อนุมัติรายการเบิกแล้ว';
      onToast(msg, 'success');
      setMgrNote('');
      await loadDetail();
      onChanged();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ดำเนินการไม่สำเร็จ', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAccountingQueue = async () => {
    setBusy(true);
    try {
      await apiRequest(`/api/claims/${claimId}/accounting/queue`, {
        method: 'POST',
        body: JSON.stringify({
          accounting_note: accNote.trim(),
          wht_amount: parseFloat(whtAmount) || 0,
          payment_method: payMethod,
        }),
      });
      onToast('ตรวจสอบเอกสารและเปลี่ยนสถานะเป็น "รอจ่าย" เรียบร้อยแล้ว', 'success');
      await loadDetail();
      onChanged();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ตั้งรอจ่ายไม่สำเร็จ', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAccountingReturn = async () => {
    if (accNote.trim().length < 3) {
      onToast('กรุณาระบุเหตุผลในช่องหมายเหตุบัญชีก่อนส่งกลับแก้ไข', 'error');
      return;
    }
    setBusy(true);
    try {
      await apiRequest(`/api/claims/${claimId}/accounting/return`, {
        method: 'POST',
        body: JSON.stringify({ note: accNote.trim() }),
      });
      onToast('ส่งกลับใบเบิกให้พนักงานแก้ไขเอกสารแล้ว', 'success');
      await loadDetail();
      onChanged();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'ส่งกลับแก้ไขไม่สำเร็จ', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payRef.trim()) {
      onToast('กรุณาระบุเลขที่อ้างอิงการโอนเงินหรือเลขที่เช็ค', 'error');
      return;
    }
    setBusy(true);
    try {
      if (slipFile) {
        const fd = new FormData();
        fd.append('file', slipFile);
        fd.append('purpose', 'payment_slip');
        await apiRequest(`/api/claims/${claimId}/attachments`, { method: 'POST', body: fd });
      }
      await apiRequest(`/api/claims/${claimId}/accounting/pay`, {
        method: 'POST',
        body: JSON.stringify({
          payment_date: payDate,
          payment_method: payMethod,
          payment_reference: payRef.trim(),
          wht_amount: parseFloat(whtAmount) || 0,
          accounting_note: accNote.trim(),
        }),
      });
      onToast('บันทึกการจ่ายเงินและอัปเดตสถานะเป็น "จ่ายแล้ว" เรียบร้อย', 'success');
      setSlipFile(null);
      setPayRef('');
      await loadDetail();
      onChanged();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'บันทึกการจ่ายเงินไม่สำเร็จ', 'error');
    } finally {
      setBusy(false);
    }
  };

  if (loading || !claim) {
    return (
      <div className="card card-pad" style={{ textAlign: 'center', color: 'var(--ink-muted)', padding: '48px' }}>
        กำลังโหลดรายละเอียดใบเบิก...
      </div>
    );
  }

  const isOwner = claim.user_id === user.id;
  const canEdit = (isOwner || user.role === 'admin') && (claim.status === 'draft' || claim.status === 'revision_requested');
  const canUploadReceipt =
    ((isOwner && ['draft', 'pending_approval', 'revision_requested'].includes(claim.status)) ||
      user.role === 'accounting' ||
      user.role === 'admin');
  const canManagerAct =
    (user.role === 'manager' || user.role === 'admin') &&
    claim.status === 'pending_approval' &&
    (user.role === 'admin' || !isOwner);
  const canAccountAct =
    (user.role === 'accounting' || user.role === 'admin') &&
    (claim.status === 'approved' || claim.status === 'pending_payment');

  const receipts = attachments.filter((a) => a.purpose !== 'payment_slip');
  const paymentSlips = attachments.filter((a) => a.purpose === 'payment_slip');
  const whtNum = Math.max(0, parseFloat(whtAmount) || 0);
  const previewNet = Math.max(0, Number(claim.total_amount) - whtNum);

  const steps = [
    { key: 'submit', label: 'ส่งใบเบิก', done: claim.status !== 'draft' },
    {
      key: 'approve',
      label: 'หัวหน้าอนุมัติ',
      done: ['approved', 'pending_payment', 'paid'].includes(claim.status),
    },
    {
      key: 'queue',
      label: 'บัญชีตรวจ / รอจ่าย',
      done: ['pending_payment', 'paid'].includes(claim.status),
    },
    { key: 'paid', label: 'จ่ายเงินแล้ว', done: claim.status === 'paid' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Top Action Bar */}
      <div
        className="no-print"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          flexWrap: 'wrap',
        }}
      >
        <button type="button" className="btn btn-sm" onClick={onBack}>
          <IconArrowLeft size={15} />
          กลับหน้ารายการ
        </button>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-sm" onClick={() => window.print()}>
            <IconPrinter size={15} />
            พิมพ์ใบเบิก
          </button>
          {canEdit && (
            <>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => onEditClaim(claim, items)}
              >
                <IconEdit size={15} />
                แก้ไข / ส่งใหม่
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ color: 'var(--danger)' }}
                onClick={handleDeleteClaim}
                disabled={busy}
              >
                <IconTrash size={15} />
                ลบ
              </button>
            </>
          )}
        </div>
      </div>

      {/* Revision / Rejection Alert Banner */}
      {(claim.status === 'revision_requested' || claim.status === 'rejected') && claim.rejection_reason && (
        <div
          style={{
            padding: '14px 16px',
            borderRadius: '10px',
            border: `1px solid ${claim.status === 'rejected' ? 'var(--status-rejected-border)' : 'var(--status-revision-border)'}`,
            background: claim.status === 'rejected' ? 'var(--status-rejected-bg)' : 'var(--status-revision-bg)',
            color: claim.status === 'rejected' ? 'var(--status-rejected-ink)' : 'var(--status-revision-ink)',
            display: 'flex',
            gap: '10px',
            alignItems: 'flex-start',
          }}
        >
          <IconAlert size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <div style={{ fontWeight: 700, fontSize: '13.5px' }}>
              {claim.status === 'rejected' ? 'รายการเบิกไม่ได้รับการอนุมัติ' : 'กรุณาแก้ไขและแนบข้อมูลเพิ่มเติม'}
            </div>
            <div style={{ fontSize: '13.5px', marginTop: 2 }}>{claim.rejection_reason}</div>
          </div>
        </div>
      )}

      {/* Header & Progress Stepper Card */}
      <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '14px',
            flexWrap: 'wrap',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <span className="mono" style={{ fontSize: '13px', fontWeight: 700, color: 'var(--accent)' }}>
                {claim.claim_no}
              </span>
              <StatusBadge status={claim.status} />
              <ExpenseTypeTag type={claim.expense_type} />
            </div>
            <h1 style={{ margin: '8px 0 4px', fontSize: '20px', fontWeight: 700, letterSpacing: '-0.015em' }}>
              {claim.title}
            </h1>
            <div style={{ fontSize: '13px', color: 'var(--ink-secondary)' }}>
              ผู้เบิก: <strong>{claim.employee_name}</strong> ({claim.employee_code}) · {claim.employee_department}
            </div>
          </div>

          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>ยอดเบิกรวม</div>
            <div className="mono" style={{ fontSize: '26px', fontWeight: 700, lineHeight: 1.15 }}>
              {formatTHB(claim.total_amount)} <span style={{ fontSize: '13px', fontWeight: 500 }}>บาท</span>
            </div>
            {claim.wht_amount > 0 && (
              <div className="mono" style={{ fontSize: '12px', color: 'var(--accent)', marginTop: 3 }}>
                หัก ณ ที่จ่าย {formatTHB(claim.wht_amount)} · จ่ายสุทธิ {formatTHB(claim.net_payable_amount)}
              </div>
            )}
          </div>
        </div>

        {/* Stepper */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: '8px',
            borderTop: '1px solid var(--border)',
            paddingTop: '14px',
          }}
        >
          {steps.map((st, idx) => (
            <div key={st.key} style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
              <div
                style={{
                  height: '4px',
                  borderRadius: '999px',
                  background: st.done ? 'var(--accent)' : 'var(--border)',
                }}
              />
              <div
                style={{
                  fontSize: '12px',
                  fontWeight: st.done ? 600 : 500,
                  color: st.done ? 'var(--ink)' : 'var(--ink-muted)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <span className="mono">{idx + 1}.</span> {st.label}
              </div>
            </div>
          ))}
        </div>

        {/* Metadata Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
            gap: '12px',
            background: 'var(--bg-subtle)',
            borderRadius: '10px',
            padding: '13px 15px',
            fontSize: '13px',
          }}
        >
          <div>
            <div style={{ fontSize: '11.5px', color: 'var(--ink-muted)' }}>วันที่เกิดค่าใช้จ่าย</div>
            <div className="mono" style={{ fontWeight: 600 }}>{formatThaiDate(claim.incurred_date)}</div>
          </div>
          <div>
            <div style={{ fontSize: '11.5px', color: 'var(--ink-muted)' }}>หมวดหมู่ / ศูนย์ต้นทุน</div>
            <div style={{ fontWeight: 600 }}>{claim.category} ({claim.cost_center})</div>
          </div>
          <div>
            <div style={{ fontSize: '11.5px', color: 'var(--ink-muted)' }}>บัญชีรับเงินพนักงาน</div>
            <div style={{ fontWeight: 600 }}>{claim.bank_name || '-'}</div>
            <div className="mono" style={{ fontSize: '12px', color: 'var(--ink-secondary)' }}>
              {claim.bank_account_no || 'ยังไม่ได้ระบุเลขบัญชี'}
            </div>
          </div>
          {claim.expense_type === 'advance' && (
            <div>
              <div style={{ fontSize: '11.5px', color: 'var(--ink-muted)' }}>กำหนดเคลียร์เงินยืม</div>
              <div className="mono" style={{ fontWeight: 600, color: 'var(--status-payout-ink)' }}>
                {formatThaiDate(claim.advance_due_date)}
              </div>
            </div>
          )}
          {claim.payment_date && (
            <div>
              <div style={{ fontSize: '11.5px', color: 'var(--ink-muted)' }}>ข้อมูลการจ่ายเงิน</div>
              <div style={{ fontWeight: 600, color: 'var(--accent)' }}>
                {formatThaiDate(claim.payment_date)} ·{' '}
                {claim.payment_method ? PAYMENT_METHOD_LABELS[claim.payment_method] : '-'}
              </div>
              <div className="mono" style={{ fontSize: '12px', color: 'var(--ink-secondary)' }}>
                Ref: {claim.payment_reference || '-'}
              </div>
            </div>
          )}
        </div>

        {claim.description && (
          <div style={{ fontSize: '13.5px', color: 'var(--ink-secondary)' }}>
            <strong style={{ color: 'var(--ink)' }}>รายละเอียด:</strong> {claim.description}
          </div>
        )}
      </div>

      {/* Manager Approval Action Box */}
      {canManagerAct && (
        <div
          className="card card-pad no-print"
          style={{ borderColor: 'var(--accent-border)', background: 'var(--accent-soft)' }}
        >
          <h2 className="card-title" style={{ marginBottom: '6px' }}>
            พิจารณาอนุมัติโดยหัวหน้างาน
          </h2>
          <p style={{ margin: '0 0 12px', fontSize: '13px', color: 'var(--ink-secondary)' }}>
            ตรวจสอบความถูกต้องของรายการย่อยและใบเสร็จก่อนกดอนุมัติเพื่อส่งต่อฝ่ายบัญชี
          </p>
          <div className="field" style={{ marginBottom: '12px' }}>
            <label className="label" htmlFor="mgr-note">
              ความเห็น / เหตุผล (จำเป็นหากขอข้อมูลเพิ่มหรือไม่อนุมัติ)
            </label>
            <textarea
              id="mgr-note"
              className="textarea"
              rows={2}
              placeholder="ระบุหมายเหตุการอนุมัติ หรือสิ่งที่ต้องการให้พนักงานแนบเพิ่มเติม..."
              value={mgrNote}
              onChange={(e) => setMgrNote(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => handleManagerDecision('approve')}
            >
              <IconCheck size={16} />
              อนุมัติรายการเบิก
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => handleManagerDecision('request_revision')}
            >
              ขอข้อมูลเพิ่มเติม / ตีกลับ
            </button>
            <button
              type="button"
              className="btn btn-danger"
              disabled={busy}
              onClick={() => handleManagerDecision('reject')}
            >
              <IconX size={16} />
              ไม่อนุมัติ
            </button>
          </div>
        </div>
      )}

      {/* Accounting Verification & Payment Recording Box */}
      {canAccountAct && (
        <div className="card card-pad no-print" style={{ borderColor: 'var(--status-payout-border)' }}>
          <h2 className="card-title" style={{ marginBottom: '4px' }}>
            การตรวจสอบและบันทึกการจ่ายเงิน (ฝ่ายบัญชี)
          </h2>
          <p style={{ margin: '0 0 14px', fontSize: '13px', color: 'var(--ink-secondary)' }}>
            ตรวจสอบเอกสารใบเสร็จ คำนวณหัก ณ ที่จ่าย (ถ้ามี) ตั้งสถานะรอจ่าย หรือบันทึกการโอนเงินพร้อมแนบสลิป
          </p>

          <form onSubmit={handleRecordPayment} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div className="form-grid-2">
              <div className="field">
                <label className="label" htmlFor="acc-wht">
                  ภาษีหัก ณ ที่จ่าย (บาท)
                </label>
                <input
                  id="acc-wht"
                  type="number"
                  min="0"
                  step="0.01"
                  className="input mono"
                  value={whtAmount}
                  onChange={(e) => setWhtAmount(e.target.value)}
                />
              </div>

              <div className="field">
                <label className="label">ยอดโอนสุทธิ</label>
                <div
                  className="input mono"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    fontWeight: 700,
                    color: 'var(--accent)',
                    background: 'var(--bg-subtle)',
                  }}
                >
                  {formatTHB(previewNet)} บาท
                </div>
              </div>

              <div className="field">
                <label className="label" htmlFor="acc-method">
                  ช่องทางการจ่ายเงิน
                </label>
                <select
                  id="acc-method"
                  className="select"
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                >
                  {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                    <option key={m} value={m}>
                      {PAYMENT_METHOD_LABELS[m]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label className="label" htmlFor="acc-date">
                  วันที่จ่ายเงิน
                </label>
                <input
                  id="acc-date"
                  type="date"
                  className="input mono"
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                />
              </div>

              <div className="field">
                <label className="label" htmlFor="acc-ref">
                  เลขที่อ้างอิงการโอน / เช็ค *
                </label>
                <input
                  id="acc-ref"
                  className="input mono"
                  placeholder="เช่น KBANK-20261124-001"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                />
              </div>

              <div className="field">
                <label className="label">สลิปการโอนเงิน (ไม่บังคับ)</label>
                <input
                  ref={slipUploadRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={(e) => setSlipFile(e.target.files?.[0] || null)}
                  style={{ display: 'none' }}
                />
                <button
                  type="button"
                  className="btn"
                  style={{ justifyContent: 'flex-start', overflow: 'hidden' }}
                  onClick={() => slipUploadRef.current?.click()}
                >
                  <IconUpload size={15} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {slipFile ? slipFile.name : 'แนบสลิปโอนเงิน'}
                  </span>
                </button>
              </div>
            </div>

            <div className="field">
              <label className="label" htmlFor="acc-note">
                หมายเหตุฝ่ายบัญชี
              </label>
              <input
                id="acc-note"
                className="input"
                placeholder="เช่น ตรวจใบกำกับภาษีครบถ้วนแล้ว หรือเหตุผลกรณีส่งกลับแก้ไข"
                value={accNote}
                onChange={(e) => setAccNote(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', paddingTop: 4 }}>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                <IconCheck size={16} />
                บันทึกการจ่ายเงิน (จ่ายแล้ว)
              </button>
              {claim.status === 'approved' && (
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={handleAccountingQueue}
                >
                  ตรวจผ่านและตั้งสถานะ "รอจ่าย"
                </button>
              )}
              <button
                type="button"
                className="btn"
                style={{ color: 'var(--danger)' }}
                disabled={busy}
                onClick={handleAccountingReturn}
              >
                ส่งกลับแก้ไขเอกสาร
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Line Items Table */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">รายละเอียดรายการย่อย ({items.length} รายการ)</h2>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>วันที่</th>
                <th>รายละเอียด / ร้านค้า</th>
                <th>เลขที่ใบเสร็จ</th>
                <th style={{ textAlign: 'right' }}>จำนวน</th>
                <th style={{ textAlign: 'right' }}>ราคา/หน่วย</th>
                <th style={{ textAlign: 'right' }}>รวม (บาท)</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it, i) => (
                <tr key={it.id || i}>
                  <td className="mono" style={{ fontSize: '12.5px', whiteSpace: 'nowrap' }}>
                    {formatThaiDate(it.item_date)}
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{it.description}</div>
                    <div style={{ fontSize: '12px', color: 'var(--ink-muted)' }}>
                      {it.merchant || '-'} {it.vat_included ? '· รวม VAT 7%' : ''}
                    </div>
                  </td>
                  <td className="mono" style={{ fontSize: '12.5px', color: 'var(--ink-secondary)' }}>
                    {it.receipt_no || '-'}
                  </td>
                  <td className="mono" style={{ textAlign: 'right' }}>
                    {it.quantity}
                  </td>
                  <td className="mono" style={{ textAlign: 'right' }}>
                    {formatTHB(it.unit_price)}
                  </td>
                  <td className="mono" style={{ textAlign: 'right', fontWeight: 600 }}>
                    {formatTHB(it.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Two-Column Attachments & Audit Log */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          gap: '16px',
          alignItems: 'start',
        }}
      >
        {/* Receipts & Payment Slips */}
        <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <h2 className="card-title">ใบเสร็จและเอกสารแนบ ({attachments.length})</h2>
            {canUploadReceipt && (
              <>
                <input
                  ref={receiptUploadRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadAttachment(f, 'receipt');
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  className="btn btn-sm no-print"
                  disabled={busy}
                  onClick={() => receiptUploadRef.current?.click()}
                >
                  <IconUpload size={14} />
                  แนบเอกสารเพิ่ม
                </button>
              </>
            )}
          </div>

          {receipts.length === 0 && paymentSlips.length === 0 ? (
            <div
              style={{
                padding: '22px',
                borderRadius: '8px',
                border: '1px dashed var(--border-strong)',
                textAlign: 'center',
                color: 'var(--ink-muted)',
                fontSize: '13px',
              }}
            >
              ยังไม่มีไฟล์ใบเสร็จหรือเอกสารแนบ
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {[...receipts, ...paymentSlips].map((att) => {
                const isSlip = att.purpose === 'payment_slip';
                return (
                  <div
                    key={att.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      padding: '10px 12px',
                      borderRadius: '9px',
                      border: '1px solid var(--border)',
                      background: isSlip ? 'var(--accent-soft)' : 'var(--bg-subtle)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                      {att.content_type === 'application/pdf' ? (
                        <IconFilePdf size={18} />
                      ) : (
                        <IconPaperclip size={18} />
                      )}
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontWeight: 600,
                            fontSize: '13px',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {att.file_name}
                        </div>
                        <div style={{ fontSize: '11.5px', color: 'var(--ink-muted)' }}>
                          {isSlip ? 'สลิปการโอนเงิน · ' : 'ใบเสร็จประกอบ · '}
                          {formatBytes(att.file_size)}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }} className="no-print">
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setLightboxAtt(att)}
                      >
                        <IconEye size={14} />
                        ดูไฟล์
                      </button>
                      {(user.role === 'admin' ||
                        (att.uploaded_by === user.id &&
                          ['draft', 'revision_requested', 'pending_approval'].includes(claim.status))) && (
                        <button
                          type="button"
                          className="btn btn-sm btn-icon"
                          onClick={() => handleDeleteAttachment(att.id)}
                          aria-label="ลบเอกสาร"
                        >
                          <IconTrash size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Audit Trail Timeline */}
        <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <h2 className="card-title">ประวัติการดำเนินการ (Audit Trail)</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {auditLogs.map((log) => (
              <div
                key={log.id}
                style={{
                  borderLeft: '2px solid var(--border-strong)',
                  paddingLeft: '12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '2px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontWeight: 600, fontSize: '13px' }}>
                    {AUDIT_ACTION_LABELS[log.action] || log.action}
                  </span>
                  <span className="mono" style={{ fontSize: '11.5px', color: 'var(--ink-muted)' }}>
                    {formatThaiDateTime(log.created_at)}
                  </span>
                </div>
                <div style={{ fontSize: '12px', color: 'var(--ink-secondary)' }}>
                  โดย {log.actor_name || 'ระบบ'}
                  {log.actor_role ? ` (${ROLE_LABELS[log.actor_role]})` : ''}
                  {log.to_status ? ` → ${STATUS_LABELS[log.to_status as keyof typeof STATUS_LABELS] || log.to_status}` : ''}
                </div>
                {log.note && (
                  <div style={{ fontSize: '12.5px', color: 'var(--ink-muted)', marginTop: 2 }}>
                    {log.note}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <ReceiptLightbox attachment={lightboxAtt} onClose={() => setLightboxAtt(null)} />
    </div>
  );
}
