import { Hono } from 'hono';
import { z } from 'zod';
import type { Env, AppVariables } from '../types';
import { generateId, hashPassword } from '../security';

export const masterRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

function requireAdmin(c: any) {
  const user = c.get('user');
  if (!user) return { error: c.json({ error: 'กรุณาเข้าสู่ระบบ' }, 401) };
  if (user.role !== 'admin') {
    return { error: c.json({ error: 'เฉพาะผู้ดูแลระบบ (Admin) เท่านั้นที่สามารถจัดการข้อมูลหลักได้' }, 403) };
  }
  return { user };
}

// Public-to-authenticated-users master data fetch (used by claim form & filters)
masterRoutes.get('/', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);

  const includeInactive = c.req.query('all') === '1' && user.role === 'admin';
  const activeClause = includeInactive ? '' : 'WHERE is_active = 1';

  const [typesRes, catsRes, ccRes, settingsRes] = await Promise.all([
    c.env.DB.prepare(`SELECT * FROM expense_types ${activeClause} ORDER BY sort_order ASC, created_at ASC`).all(),
    c.env.DB.prepare(
      `SELECT * FROM expense_categories ${activeClause} ORDER BY expense_type_code ASC, sort_order ASC, name ASC`
    ).all(),
    c.env.DB.prepare(`SELECT * FROM cost_centers ${activeClause} ORDER BY sort_order ASC, code ASC`).all(),
    c.env.DB.prepare(`SELECT key, value FROM system_settings`).all<{ key: string; value: string }>(),
  ]);

  const settings: Record<string, string> = {};
  for (const row of settingsRes.results) {
    settings[row.key] = row.value;
  }

  return c.json({
    expense_types: typesRes.results,
    categories: catsRes.results,
    cost_centers: ccRes.results,
    settings,
  });
});

// --- Expense Types CRUD (Admin) ---
const expenseTypeSchema = z.object({
  code: z
    .string()
    .min(2)
    .max(30)
    .regex(/^[a-z0-9_-]+$/, 'รหัสประเภทต้องเป็นตัวพิมพ์เล็ก a-z, ตัวเลข, - หรือ _ เท่านั้น'),
  name: z.string().min(2).max(80),
  description: z.string().max(180).optional().default(''),
  requires_due_date: z.boolean().optional().default(false),
  is_active: z.boolean().optional().default(true),
  sort_order: z.number().int().min(0).max(999).optional().default(10),
});

masterRoutes.post('/expense-types', async (c) => {
  const guard = requireAdmin(c);
  if (guard.error) return guard.error;

  const body = await c.req.json().catch(() => null);
  const parsed = expenseTypeSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'ข้อมูลประเภทการเบิกไม่ถูกต้อง' }, 400);
  }

  const d = parsed.data;
  await c.env.DB.prepare(
    `INSERT INTO expense_types (code, name, description, requires_due_date, is_active, sort_order)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(code) DO UPDATE SET
       name = excluded.name,
       description = excluded.description,
       requires_due_date = excluded.requires_due_date,
       is_active = excluded.is_active,
       sort_order = excluded.sort_order`
  )
    .bind(d.code, d.name.trim(), d.description.trim(), d.requires_due_date ? 1 : 0, d.is_active ? 1 : 0, d.sort_order)
    .run();

  return c.json({ ok: true });
});

masterRoutes.delete('/expense-types/:code', async (c) => {
  const guard = requireAdmin(c);
  if (guard.error) return guard.error;

  const code = c.req.param('code');
  const used = await c.env.DB.prepare(`SELECT COUNT(*) AS cnt FROM expense_claims WHERE expense_type = ?`)
    .bind(code)
    .first<{ cnt: number }>();

  if ((used?.cnt ?? 0) > 0) {
    await c.env.DB.prepare(`UPDATE expense_types SET is_active = 0 WHERE code = ?`).bind(code).run();
    return c.json({ ok: true, deactivated: true });
  }

  await c.env.DB.prepare(`DELETE FROM expense_types WHERE code = ?`).bind(code).run();
  return c.json({ ok: true });
});

// --- Expense Categories CRUD (Admin) ---
const categorySchema = z.object({
  id: z.string().optional(),
  expense_type_code: z.string().min(2).max(30),
  name: z.string().min(2).max(100),
  gl_code: z.string().max(30).optional().default(''),
  default_vat: z.boolean().optional().default(false),
  max_amount: z.number().min(0).nullable().optional().default(null),
  is_active: z.boolean().optional().default(true),
  sort_order: z.number().int().min(0).max(999).optional().default(10),
});

masterRoutes.post('/categories', async (c) => {
  const guard = requireAdmin(c);
  if (guard.error) return guard.error;

  const body = await c.req.json().catch(() => null);
  const parsed = categorySchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'ข้อมูลหมวดหมู่ค่าใช้จ่ายไม่ถูกต้อง' }, 400);
  }

  const d = parsed.data;
  const id = d.id?.trim() || generateId('cat');
  await c.env.DB.prepare(
    `INSERT INTO expense_categories (id, expense_type_code, name, gl_code, default_vat, max_amount, is_active, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       expense_type_code = excluded.expense_type_code,
       name = excluded.name,
       gl_code = excluded.gl_code,
       default_vat = excluded.default_vat,
       max_amount = excluded.max_amount,
       is_active = excluded.is_active,
       sort_order = excluded.sort_order`
  )
    .bind(
      id,
      d.expense_type_code,
      d.name.trim(),
      d.gl_code.trim(),
      d.default_vat ? 1 : 0,
      d.max_amount,
      d.is_active ? 1 : 0,
      d.sort_order
    )
    .run();

  return c.json({ ok: true, id });
});

masterRoutes.delete('/categories/:id', async (c) => {
  const guard = requireAdmin(c);
  if (guard.error) return guard.error;

  const id = c.req.param('id');
  await c.env.DB.prepare(`DELETE FROM expense_categories WHERE id = ?`).bind(id).run();
  return c.json({ ok: true });
});

// --- Cost Centers CRUD (Admin) ---
const costCenterSchema = z.object({
  code: z
    .string()
    .min(2)
    .max(30)
    .regex(/^[A-Z0-9_-]+$/, 'รหัสศูนย์ต้นทุนต้องเป็นตัวพิมพ์ใหญ่ A-Z, ตัวเลข, - หรือ _'),
  name: z.string().min(2).max(120),
  budget_limit: z.number().min(0).nullable().optional().default(null),
  is_active: z.boolean().optional().default(true),
  sort_order: z.number().int().min(0).max(999).optional().default(10),
});

masterRoutes.post('/cost-centers', async (c) => {
  const guard = requireAdmin(c);
  if (guard.error) return guard.error;

  const body = await c.req.json().catch(() => null);
  const parsed = costCenterSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: parsed.error.issues[0]?.message || 'ข้อมูลศูนย์ต้นทุนไม่ถูกต้อง' }, 400);
  }

  const d = parsed.data;
  await c.env.DB.prepare(
    `INSERT INTO cost_centers (code, name, budget_limit, is_active, sort_order)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(code) DO UPDATE SET
       name = excluded.name,
       budget_limit = excluded.budget_limit,
       is_active = excluded.is_active,
       sort_order = excluded.sort_order`
  )
    .bind(d.code.toUpperCase(), d.name.trim(), d.budget_limit, d.is_active ? 1 : 0, d.sort_order)
    .run();

  return c.json({ ok: true });
});

masterRoutes.delete('/cost-centers/:code', async (c) => {
  const guard = requireAdmin(c);
  if (guard.error) return guard.error;

  const code = c.req.param('code');
  const used = await c.env.DB.prepare(`SELECT COUNT(*) AS cnt FROM expense_claims WHERE cost_center = ?`)
    .bind(code)
    .first<{ cnt: number }>();

  if ((used?.cnt ?? 0) > 0) {
    await c.env.DB.prepare(`UPDATE cost_centers SET is_active = 0 WHERE code = ?`).bind(code).run();
    return c.json({ ok: true, deactivated: true });
  }
  await c.env.DB.prepare(`DELETE FROM cost_centers WHERE code = ?`).bind(code).run();
  return c.json({ ok: true });
});

// --- System & Accounting Policy Settings (Admin) ---
const settingsSchema = z.object({
  company_name: z.string().min(2).max(160),
  company_tax_id: z.string().max(30),
  receipt_required_min_amount: z.string().max(20),
  accounting_lock_date: z.string().max(20),
});

masterRoutes.put('/settings', async (c) => {
  const guard = requireAdmin(c);
  if (guard.error) return guard.error;

  const body = await c.req.json().catch(() => null);
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'ข้อมูลการตั้งค่าบริษัทไม่ถูกต้อง' }, 400);
  }

  const entries = Object.entries(parsed.data);
  const stmts = entries.map(([key, value]) =>
    c.env.DB.prepare(
      `INSERT INTO system_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    ).bind(key, value.trim())
  );
  await c.env.DB.batch(stmts);
  return c.json({ ok: true });
});

// --- User Management (Admin) ---
const createUserSchema = z.object({
  employee_code: z.string().min(2).max(20),
  email: z.string().email().max(140),
  name: z.string().min(2).max(100),
  department: z.string().min(2).max(80),
  position: z.string().min(2).max(80),
  role: z.enum(['employee', 'manager', 'accounting', 'admin']),
  manager_id: z.string().nullable().optional().default(null),
  password: z.string().min(8).max(128),
});

const updateUserSchema = z.object({
  name: z.string().min(2).max(100),
  department: z.string().min(2).max(80),
  position: z.string().min(2).max(80),
  role: z.enum(['employee', 'manager', 'accounting', 'admin']),
  manager_id: z.string().nullable().optional().default(null),
  is_active: z.boolean(),
});

masterRoutes.post('/users', async (c) => {
  const guard = requireAdmin(c);
  if (guard.error) return guard.error;

  const body = await c.req.json().catch(() => null);
  const parsed = createUserSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'ข้อมูลพนักงานใหม่ไม่ครบถ้วนหรือรหัสผ่านสั้นกว่า 8 ตัวอักษร' }, 400);
  }

  const d = parsed.data;
  const { hash, salt } = await hashPassword(d.password);
  const id = generateId('usr');

  try {
    await c.env.DB.prepare(
      `INSERT INTO users (id, employee_code, email, name, department, position, role, manager_id, password_hash, password_salt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        id,
        d.employee_code.trim().toUpperCase(),
        d.email.trim().toLowerCase(),
        d.name.trim(),
        d.department.trim(),
        d.position.trim(),
        d.role,
        d.manager_id || null,
        hash,
        salt
      )
      .run();
  } catch {
    return c.json({ error: 'รหัสพนักงานหรืออีเมลนี้มีอยู่ในระบบแล้ว' }, 409);
  }

  return c.json({ ok: true, id }, 201);
});

masterRoutes.patch('/users/:id', async (c) => {
  const guard = requireAdmin(c);
  if (guard.error) return guard.error;

  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = updateUserSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'ข้อมูลแก้ไขพนักงานไม่ถูกต้อง' }, 400);
  }

  if (id === guard.user.id && !parsed.data.is_active) {
    return c.json({ error: 'ไม่สามารถปิดการใช้งานบัญชีผู้ดูแลระบบที่กำลังใช้งานอยู่ได้' }, 400);
  }

  const d = parsed.data;
  await c.env.DB.prepare(
    `UPDATE users SET name = ?, department = ?, position = ?, role = ?, manager_id = ?, is_active = ? WHERE id = ?`
  )
    .bind(d.name.trim(), d.department.trim(), d.position.trim(), d.role, d.manager_id || null, d.is_active ? 1 : 0, id)
    .run();

  return c.json({ ok: true });
});
