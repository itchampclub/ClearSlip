import * as XLSX from 'xlsx';
import type { ExpenseClaim } from '../types';
import { EXPENSE_TYPE_LABELS, PAYMENT_METHOD_LABELS, STATUS_LABELS } from './format';

interface ExportItemRow {
  claim_no: string;
  claim_title: string;
  expense_type: ExpenseClaim['expense_type'];
  claim_status: ExpenseClaim['status'];
  employee_code: string;
  employee_name: string;
  employee_department: string;
  item_date: string;
  category: string;
  description: string;
  merchant: string;
  quantity: number;
  unit_price: number;
  amount: number;
  vat_included: number;
  receipt_no: string;
}

export function exportClaimsToExcel(payload: {
  claims: ExpenseClaim[];
  items: ExportItemRow[];
  exported_at: string;
  exported_by: string;
}) {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Summary Ledger
  const summaryRows = payload.claims.map((c, index) => ({
    ลำดับ: index + 1,
    เลขที่ใบเบิก: c.claim_no,
    วันที่เกิดค่าใช้จ่าย: c.incurred_date,
    รหัสพนักงาน: c.employee_code || '-',
    ชื่อพนักงาน: c.employee_name || '-',
    แผนก: c.employee_department || '-',
    ประเภทค่าใช้จ่าย: EXPENSE_TYPE_LABELS[c.expense_type] || c.expense_type,
    หมวดหมู่: c.category,
    ศูนย์ต้นทุน: c.cost_center,
    หัวข้อรายการ: c.title,
    'ยอดเบิกรวม (บาท)': Number(c.total_amount ?? 0),
    'ภาษีหัก ณ ที่จ่าย (บาท)': Number(c.wht_amount ?? 0),
    'ยอดจ่ายสุทธิ (บาท)': Number(c.net_payable_amount ?? c.total_amount ?? 0),
    สถานะ: STATUS_LABELS[c.status] || c.status,
    ผู้อนุมัติ: c.approver_name || '-',
    ผู้ตรวจสอบบัญชี: c.accounting_name || '-',
    วันที่จ่ายเงิน: c.payment_date || '-',
    ช่องทางจ่าย: c.payment_method ? PAYMENT_METHOD_LABELS[c.payment_method] : '-',
    เลขที่อ้างอิงการโอน: c.payment_reference || '-',
    ธนาคารผู้รับเงิน: c.bank_name || '-',
    เลขที่บัญชี: c.bank_account_no || '-',
    กำหนดเคลียร์เงินยืม: c.advance_due_date || '-',
    หมายเหตุบัญชี: c.accounting_note || '-',
  }));

  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  wsSummary['!cols'] = [
    { wch: 6 },
    { wch: 18 },
    { wch: 14 },
    { wch: 12 },
    { wch: 22 },
    { wch: 20 },
    { wch: 18 },
    { wch: 24 },
    { wch: 12 },
    { wch: 36 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 20 },
    { wch: 20 },
    { wch: 14 },
    { wch: 18 },
    { wch: 22 },
    { wch: 22 },
    { wch: 18 },
    { wch: 16 },
    { wch: 30 },
  ];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'สรุปรายการเบิกจ่าย');

  // Sheet 2: Line Items Detail
  const itemRows = payload.items.map((it, index) => ({
    ลำดับ: index + 1,
    เลขที่ใบเบิก: it.claim_no,
    รหัสพนักงาน: it.employee_code,
    ชื่อพนักงาน: it.employee_name,
    แผนก: it.employee_department,
    ประเภท: EXPENSE_TYPE_LABELS[it.expense_type] || it.expense_type,
    สถานะใบเบิก: STATUS_LABELS[it.claim_status] || it.claim_status,
    วันที่รายการ: it.item_date,
    หมวดย่อย: it.category,
    รายละเอียด: it.description,
    ร้านค้า_ผู้ขาย: it.merchant || '-',
    เลขที่ใบเสร็จ: it.receipt_no || '-',
    รวม_VAT: it.vat_included ? 'ใช่' : 'ไม่',
    จำนวน: Number(it.quantity),
    'ราคาต่อหน่วย (บาท)': Number(it.unit_price),
    'จำนวนเงิน (บาท)': Number(it.amount),
  }));

  const wsItems = XLSX.utils.json_to_sheet(itemRows);
  wsItems['!cols'] = [
    { wch: 6 },
    { wch: 18 },
    { wch: 12 },
    { wch: 22 },
    { wch: 20 },
    { wch: 16 },
    { wch: 16 },
    { wch: 14 },
    { wch: 20 },
    { wch: 36 },
    { wch: 22 },
    { wch: 16 },
    { wch: 10 },
    { wch: 10 },
    { wch: 16 },
    { wch: 16 },
  ];
  XLSX.utils.book_append_sheet(wb, wsItems, 'รายละเอียดรายการย่อย');

  const dateStamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `ClearSlip-Expense-Report-${dateStamp}.xlsx`);
}
