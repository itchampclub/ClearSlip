export type UserRole = 'employee' | 'manager' | 'accounting' | 'admin';
export type ExpenseType = string;

export interface MasterExpenseType {
  code: string;
  name: string;
  description: string;
  requires_due_date: number;
  is_active: number;
  sort_order: number;
}

export interface MasterCategory {
  id: string;
  expense_type_code: string;
  name: string;
  gl_code: string;
  default_vat: number;
  max_amount: number | null;
  is_active: number;
  sort_order: number;
}

export interface MasterCostCenter {
  code: string;
  name: string;
  budget_limit: number | null;
  is_active: number;
  sort_order: number;
}

export interface MasterData {
  expense_types: MasterExpenseType[];
  categories: MasterCategory[];
  cost_centers: MasterCostCenter[];
  settings: Record<string, string>;
}
export type ClaimStatus =
  | 'draft'
  | 'pending_approval'
  | 'revision_requested'
  | 'approved'
  | 'pending_payment'
  | 'paid'
  | 'rejected';
export type PaymentMethod = 'bank_transfer' | 'promptpay' | 'cash' | 'cheque';

export interface AuthUser {
  id: string;
  employee_code: string;
  email: string;
  name: string;
  department: string;
  position: string;
  role: UserRole;
  manager_id: string | null;
  bank_name: string;
  bank_account_no: string;
  bank_account_name: string;
}

export interface ExpenseClaim {
  id: string;
  claim_no: string;
  user_id: string;
  title: string;
  expense_type: ExpenseType;
  category: string;
  cost_center: string;
  description: string;
  incurred_date: string;
  total_amount: number;
  status: ClaimStatus;
  submitted_at: string | null;
  approved_by: string | null;
  approved_at: string | null;
  rejection_reason: string | null;
  accounting_reviewed_by: string | null;
  accounting_reviewed_at: string | null;
  accounting_note: string | null;
  wht_amount: number;
  net_payable_amount: number;
  payment_date: string | null;
  payment_method: PaymentMethod | null;
  payment_reference: string | null;
  advance_due_date: string | null;
  created_at: string;
  updated_at: string;
  employee_name?: string;
  employee_code?: string;
  employee_email?: string;
  employee_department?: string;
  employee_position?: string;
  bank_name?: string;
  bank_account_no?: string;
  bank_account_name?: string;
  approver_name?: string | null;
  accounting_name?: string | null;
  receipt_count?: number;
  item_count?: number;
}

export interface ExpenseItem {
  id?: string;
  claim_id?: string;
  item_date: string;
  category: string;
  description: string;
  merchant: string;
  quantity: number;
  unit_price: number;
  amount: number;
  vat_included: boolean | number;
  receipt_no: string;
  sort_order?: number;
}

export interface Attachment {
  id: string;
  claim_id: string;
  uploaded_by: string;
  uploader_name?: string;
  purpose: 'receipt' | 'payment_slip' | 'supporting';
  file_name: string;
  content_type: string;
  file_size: number;
  sha256_hash: string;
  created_at: string;
}

export interface AuditLog {
  id: string;
  claim_id: string | null;
  claim_no?: string | null;
  actor_id: string | null;
  actor_name: string | null;
  actor_role: UserRole | null;
  action: string;
  from_status: string | null;
  to_status: string | null;
  note: string;
  ip_address: string | null;
  created_at: string;
}

export interface DashboardData {
  by_status: Record<string, { count: number; total: number }>;
  by_type: Array<{ expense_type: ExpenseType; cnt: number; total: number }>;
  recent_claims: ExpenseClaim[];
  badges: {
    pending_approval: number;
    accounting_queue: number;
  };
}
