-- Migration 0002: Master Data Management, Company Settings, Push Subscriptions & Flexible Expense Types
PRAGMA foreign_keys = OFF;

-- 1. Master Data Tables
CREATE TABLE IF NOT EXISTS expense_types (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  requires_due_date INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS expense_categories (
  id TEXT PRIMARY KEY,
  expense_type_code TEXT NOT NULL,
  name TEXT NOT NULL,
  gl_code TEXT NOT NULL DEFAULT '',
  default_vat INTEGER NOT NULL DEFAULT 0,
  max_amount REAL,
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_exp_cat_type ON expense_categories(expense_type_code);

CREATE TABLE IF NOT EXISTS cost_centers (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  budget_limit REAL,
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2. Web Push Subscriptions Table
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_push_user_id ON push_subscriptions(user_id);

-- 3. Relax hardcoded CHECK constraint on expense_claims.expense_type so Admin can add custom types
CREATE TABLE IF NOT EXISTS expense_claims_new (
  id TEXT PRIMARY KEY,
  claim_no TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  expense_type TEXT NOT NULL,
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

INSERT INTO expense_claims_new SELECT * FROM expense_claims;
DROP TABLE expense_claims;
ALTER TABLE expense_claims_new RENAME TO expense_claims;

CREATE INDEX IF NOT EXISTS idx_claims_user_id ON expense_claims(user_id);
CREATE INDEX IF NOT EXISTS idx_claims_status ON expense_claims(status);
CREATE INDEX IF NOT EXISTS idx_claims_type ON expense_claims(expense_type);
CREATE INDEX IF NOT EXISTS idx_claims_created_at ON expense_claims(created_at DESC);

-- 4. Seed Default Master Data (Idempotent)
INSERT OR IGNORE INTO expense_types (code, name, description, requires_due_date, is_active, sort_order) VALUES
  ('travel', 'ค่าเดินทาง', 'น้ำมัน ทางด่วน ที่พัก ตั๋วเดินทาง', 0, 1, 1),
  ('general', 'ค่าใช้จ่ายทั่วไป', 'อุปกรณ์สำนักงาน ซอฟต์แวร์ รับรอง', 0, 1, 2),
  ('advance', 'เงินยืมล่วงหน้า', 'สำรองจ่ายล่วงหน้าก่อนเกิดรายการ', 1, 1, 3);

INSERT OR IGNORE INTO expense_categories (id, expense_type_code, name, gl_code, default_vat, is_active, sort_order) VALUES
  ('cat_trv_1', 'travel', 'ค่าเดินทางและที่พัก', '5210-01', 1, 1, 1),
  ('cat_trv_2', 'travel', 'ค่าน้ำมันและทางด่วน', '5210-02', 1, 1, 2),
  ('cat_trv_3', 'travel', 'ค่าโดยสารสาธารณะ / Grab', '5210-03', 0, 1, 3),
  ('cat_trv_4', 'travel', 'ตั๋วเครื่องบิน / รถไฟ', '5210-04', 1, 1, 4),
  ('cat_trv_5', 'travel', 'เบี้ยเลี้ยงเดินทางต่างจังหวัด', '5210-05', 0, 1, 5),
  ('cat_gen_1', 'general', 'วัสดุสำนักงานและอุปกรณ์', '5310-01', 1, 1, 1),
  ('cat_gen_2', 'general', 'ค่ารับรองและสื่อประชาสัมพันธ์', '5320-01', 0, 1, 2),
  ('cat_gen_3', 'general', 'ซอฟต์แวร์และบริการออนไลน์', '5330-01', 0, 1, 3),
  ('cat_gen_4', 'general', 'ค่าส่งเอกสารและพัสดุ', '5340-01', 0, 1, 4),
  ('cat_gen_5', 'general', 'ค่าซ่อมบำรุงและเบ็ดเตล็ด', '5350-01', 1, 1, 5),
  ('cat_adv_1', 'advance', 'เงินยืมทดรองจ่ายงานอีเวนต์', '1140-01', 0, 1, 1),
  ('cat_adv_2', 'advance', 'เงินยืมทดรองจ่ายเดินทาง', '1140-02', 0, 1, 2),
  ('cat_adv_3', 'advance', 'เงินยืมทดรองจัดซื้อหน้างาน', '1140-03', 0, 1, 3),
  ('cat_adv_4', 'advance', 'เงินยืมทดรองจ่ายอื่นๆ', '1140-04', 0, 1, 4);

INSERT OR IGNORE INTO cost_centers (code, name, budget_limit, is_active, sort_order) VALUES
  ('HQ-OPS', 'สำนักงานใหญ่', 150000, 1, 1),
  ('BD-HQ', 'ฝ่ายพัฒนาธุรกิจ (ส่วนกลาง)', 120000, 1, 2),
  ('BD-EAST', 'ฝ่ายขายภาคตะวันออก', 80000, 1, 3),
  ('BD-NORTH', 'ฝ่ายขายภาคเหนือ', 80000, 1, 4),
  ('MKT-EVENT', 'การตลาดและอีเวนต์', 200000, 1, 5),
  ('IT-OPS', 'เทคโนโลยีและระบบ', 100000, 1, 6),
  ('FIN-ACC', 'บัญชีและการเงิน', 60000, 1, 7);

INSERT OR IGNORE INTO system_settings (key, value) VALUES
  ('company_name', 'บริษัท เคลียร์สลิป โซลูชันส์ จำกัด'),
  ('company_tax_id', '0105568001234'),
  ('receipt_required_min_amount', '500'),
  ('accounting_lock_date', '');

PRAGMA foreign_keys = ON;
