import type { ClaimStatus, ExpenseType, PaymentMethod, UserRole } from '../types';

export const STATUS_LABELS: Record<ClaimStatus, string> = {
  draft: 'แบบร่าง',
  pending_approval: 'รออนุมัติ',
  revision_requested: 'ขอข้อมูลเพิ่มเติม',
  approved: 'อนุมัติแล้ว',
  pending_payment: 'รอจ่าย',
  paid: 'จ่ายแล้ว',
  rejected: 'ไม่อนุมัติ',
};

export const EXPENSE_TYPE_LABELS: Record<string, string> = {
  travel: 'ค่าเดินทาง',
  general: 'ค่าใช้จ่ายทั่วไป',
  advance: 'เงินยืมล่วงหน้า',
};

export function getExpenseTypeLabel(code: string, types?: Array<{ code: string; name: string }>): string {
  const found = types?.find((t) => t.code === code);
  if (found) return found.name;
  return EXPENSE_TYPE_LABELS[code] || code;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  employee: 'พนักงาน',
  manager: 'หัวหน้างาน',
  accounting: 'ฝ่ายบัญชี',
  admin: 'ผู้ดูแลระบบ',
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  bank_transfer: 'โอนผ่านธนาคาร',
  promptpay: 'พร้อมเพย์ (PromptPay)',
  cash: 'เงินสดย่อย',
  cheque: 'เช็คสั่งจ่าย',
};

export const EXPENSE_CATEGORIES: Record<ExpenseType, string[]> = {
  travel: [
    'ค่าเดินทางและที่พัก',
    'ค่าน้ำมันและทางด่วน',
    'ค่าโดยสารสาธารณะ / Grab',
    'ตั๋วเครื่องบิน / รถไฟ',
    'เบี้ยเลี้ยงเดินทางต่างจังหวัด',
  ],
  general: [
    'วัสดุสำนักงานและอุปกรณ์',
    'ค่ารับรองและสื่อประชาสัมพันธ์',
    'ซอฟต์แวร์และบริการออนไลน์',
    'ค่าส่งเอกสารและพัสดุ',
    'ค่าซ่อมบำรุงและเบ็ดเตล็ด',
  ],
  advance: [
    'เงินยืมทดรองจ่ายงานอีเวนต์',
    'เงินยืมทดรองจ่ายเดินทาง',
    'เงินยืมทดรองจัดซื้อหน้างาน',
    'เงินยืมทดรองจ่ายอื่นๆ',
  ],
};

export const COST_CENTERS = [
  { code: 'HQ-OPS', label: 'HQ-OPS — สำนักงานใหญ่' },
  { code: 'BD-HQ', label: 'BD-HQ — ฝ่ายพัฒนาธุรกิจ (ส่วนกลาง)' },
  { code: 'BD-EAST', label: 'BD-EAST — ฝ่ายขายภาคตะวันออก' },
  { code: 'BD-NORTH', label: 'BD-NORTH — ฝ่ายขายภาคเหนือ' },
  { code: 'MKT-EVENT', label: 'MKT-EVENT — การตลาดและอีเวนต์' },
  { code: 'IT-OPS', label: 'IT-OPS — เทคโนโลยีและระบบ' },
  { code: 'FIN-ACC', label: 'FIN-ACC — บัญชีและการเงิน' },
];

export const THAI_BANK_GROUPS: Array<{ label: string; banks: string[] }> = [
  {
    label: 'ธนาคารพาณิชย์ไทย',
    banks: [
      'ธนาคารกสิกรไทย (KBANK)',
      'ธนาคารไทยพาณิชย์ (SCB)',
      'ธนาคารกรุงเทพ (BBL)',
      'ธนาคารกรุงไทย (KTB)',
      'ธนาคารกรุงศรีอยุธยา (BAY)',
      'ธนาคารทหารไทยธนชาต (ttb)',
      'ธนาคารเกียรตินาคินภัทร (KKP)',
      'ธนาคารซีไอเอ็มบี ไทย (CIMBT)',
      'ธนาคารทิสโก้ (TISCO)',
      'ธนาคารยูโอบี (UOB)',
      'ธนาคารแลนด์ แอนด์ เฮ้าส์ (LH Bank)',
      'ธนาคารไอซีบีซี (ไทย) (ICBC Thai)',
      'ธนาคารไทยเครดิต (Thai Credit)',
      'ธนาคารสแตนดาร์ดชาร์เตอร์ด (ไทย) (SCBT)',
      'ธนาคารแห่งประเทศจีน (ไทย) (BOC Thai)',
      'ธนาคารเมกะ สากลพาณิชย์ (Mega ICBC)',
      'ธนาคารเอเอ็นแซด (ไทย) (ANZ Thai)',
      'ธนาคารซูมิโตโม มิตซุย ทรัสต์ (ไทย) (SMTB Thai)',
    ],
  },
  {
    label: 'ธนาคารเฉพาะกิจของรัฐ (SFIs)',
    banks: [
      'ธนาคารออมสิน (GSB)',
      'ธนาคารเพื่อการเกษตรและสหกรณ์การเกษตร (ธ.ก.ส. / BAAC)',
      'ธนาคารอาคารสงเคราะห์ (ธอส. / GHB)',
      'ธนาคารอิสลามแห่งประเทศไทย (IBank)',
      'ธนาคารพัฒนาวิสาหกิจขนาดกลางและขนาดย่อมแห่งประเทศไทย (SME D Bank)',
      'ธนาคารเพื่อการส่งออกและนำเข้าแห่งประเทศไทย (EXIM Bank)',
    ],
  },
  {
    label: 'ช่องทางรับเงินอื่น',
    banks: ['พร้อมเพย์ (PromptPay)'],
  },
];

export const ALL_THAI_BANKS: string[] = THAI_BANK_GROUPS.flatMap((g) => g.banks);

export function formatTHB(amount: number | undefined | null): string {
  const num = Number(amount ?? 0);
  return new Intl.NumberFormat('th-TH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatThaiDate(dateStr: string | null | undefined): string {
  if (!dateStr) return '-';
  const d = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat('th-TH', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function formatThaiDateTime(dateStr: string | null | undefined): string {
  if (!dateStr) return '-';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat('th-TH', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0].slice(0, 1)}${parts[1].slice(0, 1)}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}
