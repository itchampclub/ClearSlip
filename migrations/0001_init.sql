-- ClearSlip Employee Expense Reimbursement System Schema
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  employee_code TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  department TEXT NOT NULL,
  position TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('employee', 'manager', 'accounting', 'admin')),
  manager_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  bank_name TEXT NOT NULL DEFAULT '',
  bank_account_no TEXT NOT NULL DEFAULT '',
  bank_account_name TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  reset_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS expense_claims (
  id TEXT PRIMARY KEY,
  claim_no TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  expense_type TEXT NOT NULL CHECK (expense_type IN ('travel', 'general', 'advance')),
  category TEXT NOT NULL,
  cost_center TEXT NOT NULL DEFAULT 'HQ-OPS',
  description TEXT NOT NULL DEFAULT '',
  incurred_date TEXT NOT NULL,
  total_amount REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (
    status IN (
      'draft',
      'pending_approval',
      'revision_requested',
      'approved',
      'pending_payment',
      'paid',
      'rejected'
    )
  ),
  submitted_at TEXT,
  approved_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  approved_at TEXT,
  rejection_reason TEXT,
  accounting_reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  accounting_reviewed_at TEXT,
  accounting_note TEXT,
  wht_amount REAL NOT NULL DEFAULT 0,
  net_payable_amount REAL NOT NULL DEFAULT 0,
  payment_date TEXT,
  payment_method TEXT CHECK (payment_method IS NULL OR payment_method IN ('bank_transfer', 'promptpay', 'cash', 'cheque')),
  payment_reference TEXT,
  advance_due_date TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_claims_user_id ON expense_claims(user_id);
CREATE INDEX IF NOT EXISTS idx_claims_status ON expense_claims(status);
CREATE INDEX IF NOT EXISTS idx_claims_type ON expense_claims(expense_type);
CREATE INDEX IF NOT EXISTS idx_claims_created_at ON expense_claims(created_at DESC);

CREATE TABLE IF NOT EXISTS expense_items (
  id TEXT PRIMARY KEY,
  claim_id TEXT NOT NULL REFERENCES expense_claims(id) ON DELETE CASCADE,
  item_date TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  merchant TEXT NOT NULL DEFAULT '',
  quantity REAL NOT NULL DEFAULT 1,
  unit_price REAL NOT NULL DEFAULT 0,
  amount REAL NOT NULL DEFAULT 0,
  vat_included INTEGER NOT NULL DEFAULT 0,
  receipt_no TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_items_claim_id ON expense_items(claim_id);

CREATE TABLE IF NOT EXISTS attachments (
  id TEXT PRIMARY KEY,
  claim_id TEXT NOT NULL REFERENCES expense_claims(id) ON DELETE CASCADE,
  uploaded_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  purpose TEXT NOT NULL DEFAULT 'receipt' CHECK (purpose IN ('receipt', 'payment_slip', 'supporting')),
  file_name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  file_size INTEGER NOT NULL,
  r2_key TEXT NOT NULL UNIQUE,
  sha256_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_attachments_claim_id ON attachments(claim_id);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  claim_id TEXT REFERENCES expense_claims(id) ON DELETE CASCADE,
  actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  note TEXT NOT NULL DEFAULT '',
  ip_address TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_audit_claim_id ON audit_logs(claim_id);
CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_logs(created_at DESC);
