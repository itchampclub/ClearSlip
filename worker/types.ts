export type UserRole = 'employee' | 'manager' | 'accounting' | 'admin';

export type ExpenseType = string;

export type ClaimStatus =
  | 'draft'
  | 'pending_approval'
  | 'revision_requested'
  | 'approved'
  | 'pending_payment'
  | 'paid'
  | 'rejected';

export type PaymentMethod = 'bank_transfer' | 'promptpay' | 'cash' | 'cheque';

export interface Env {
  DB: D1Database;
  RECEIPTS: R2Bucket;
  ASSETS: Fetcher;
  AI?: Ai;
  APP_MODE?: string;
  OCR_ENABLED?: string;
  BOOTSTRAP_ADMIN_EMAIL?: string;
  BOOTSTRAP_ADMIN_PASSWORD?: string;
  DEMO_API_LIMIT?: RateLimit;
  DEMO_LOGIN_LIMIT?: RateLimit;
  VAPID_SUBJECT?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_JWK?: string;
}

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

export type AppMode = 'self-hosted' | 'local-demo' | 'public-demo';

export interface AppVariables {
  appMode: AppMode;
  user: AuthUser | null;
  sessionTokenHash: string | null;
}
