import { Hono } from 'hono';
import { z } from 'zod';
import type { Env, AppVariables, AuthUser, ClaimStatus } from '../types';
import { generateId, getClientIp, roundMoney } from '../security';
import { sendPushToUsers } from '../push';

export const claimsRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

async function getRoleUserIds(db: D1Database, roles: string[]): Promise<string[]> {
  const placeholders = roles.map(() => '?').join(',');
  const rows = await db
    .prepare(`SELECT id FROM users WHERE is_active = 1 AND role IN (${placeholders})`)
    .bind(...roles)
    .all<{ id: string }>();
  return rows.results.map((r) => r.id);
}

const itemSchema = z.object({
  item_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  category: z.string().min(1).max(80),
  description: z.string().min(1).max(240),
  merchant: z.string().max(120).optional().default(''),
  quantity: z.number().positive().max(10000),
  unit_price: z.number().min(0).max(10_000_000),
  vat_included: z.boolean().optional().default(false),
  receipt_no: z.string().max(60).optional().default(''),
});

const claimPayloadSchema = z.object({
  title: z.string().min(3).max(160),
  expense_type: z.string().min(2).max(30),
  category: z.string().min(1).max(100),
  cost_center: z.string().min(1).max(40).default('HQ-OPS'),
  description: z.string().max(1000).optional().default(''),
  incurred_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  advance_due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  submit: z.boolean().optional().default(true),
  items: z.array(itemSchema).min(1).max(50),
});

const decisionSchema = z.object({
  action: z.enum(['approve', 'reject', 'request_revision']),
  note: z.string().max(500).optional().default(''),
});

const accountingQueueSchema = z.object({
  accounting_note: z.string().max(500).optional().default(''),
  wht_amount: z.number().min(0).max(10_000_000).optional().default(0),
  payment_method: z.enum(['bank_transfer', 'promptpay', 'cash', 'cheque']).optional().default('bank_transfer'),
});

const recordPaymentSchema = z.object({
  payment_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  payment_method: z.enum(['bank_transfer', 'promptpay', 'cash', 'cheque']),
  payment_reference: z.string().min(1).max(100),
  wht_amount: z.number().min(0).max(10_000_000).optional().default(0),
  accounting_note: z.string().max(500).optional().default(''),
});

export function canViewClaim(user: AuthUser, claimUserId: string, claimOwnerManagerId: string | null): boolean {
  if (user.role === 'admin' || user.role === 'accounting') return true;
  if (user.id === claimUserId) return true;
  if (user.role === 'manager' && claimOwnerManagerId === user.id) return true;
  return false;
}

async function nextClaimNo(db: D1Database): Promise<string> {
  const now = new Date();
  const ym = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const prefix = `EXP-${ym}-`;
  const row = await db
    .prepare(`SELECT claim_no FROM expense_claims WHERE claim_no LIKE ? ORDER BY claim_no DESC LIMIT 1`)
    .bind(`${prefix}%`)
    .first<{ claim_no: string }>();

  let seq = 1;
  if (row?.claim_no) {
    const tail = parseInt(row.claim_no.slice(prefix.length), 10);
    if (!Number.isNaN(tail)) seq = tail + 1;
  }
  return `${prefix}${String(seq).padStart(4, '0')}`;
}

async function logAudit(
  db: D1Database,
  claimId: string,
  actorId: string,
  action: string,
  fromStatus: string | null,
  toStatus: string | null,
  note: string,
  ip: string
) {
  await db
    .prepare(
      `INSERT INTO audit_logs (id, claim_id, actor_id, action, from_status, to_status, note, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(generateId('aud'), claimId, actorId, action, fromStatus, toStatus, note, ip)
    .run();
}

// List claims (RBAC scoped)
claimsRoutes.get('/', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);

  const scope = c.req.query('scope') || 'default'; // mine | team | accounting | all
  const status = c.req.query('status') || '';
  const type = c.req.query('type') || '';
  const search = (c.req.query('q') || '').trim();
  const dateFrom = c.req.query('date_from') || '';
  const dateTo = c.req.query('date_to') || '';

  const where: string[] = ['1=1'];
  const params: (string | number)[] = [];

  if (scope === 'mine') {
    where.push('ec.user_id = ?');
    params.push(user.id);
  } else if (scope === 'team') {
    if (user.role === 'admin') {
      // Admin sees all team claims
    } else if (user.role === 'manager') {
      where.push('(u.manager_id = ? OR ec.user_id = ?)');
      params.push(user.id, user.id);
    } else {
      where.push('ec.user_id = ?');
      params.push(user.id);
    }
  } else if (scope === 'accounting') {
    if (user.role !== 'accounting' && user.role !== 'admin') {
      return c.json({ error: 'ไม่มีสิทธิ์เข้าถึงรายการฝ่ายบัญชี' }, 403);
    }
    where.push("ec.status IN ('approved', 'pending_payment', 'paid')");
  } else {
    // Default role-appropriate visibility
    if (user.role === 'employee') {
      where.push('ec.user_id = ?');
      params.push(user.id);
    } else if (user.role === 'manager') {
      where.push('(u.manager_id = ? OR ec.user_id = ?)');
      params.push(user.id, user.id);
    }
    // accounting & admin see all
  }

  if (status && status !== 'all') {
    where.push('ec.status = ?');
    params.push(status);
  }
  if (type && type !== 'all') {
    where.push('ec.expense_type = ?');
    params.push(type);
  }
  if (search) {
    where.push('(ec.claim_no LIKE ? OR ec.title LIKE ? OR u.name LIKE ? OR ec.category LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like, like);
  }
  if (dateFrom) {
    where.push('ec.incurred_date >= ?');
    params.push(dateFrom);
  }
  if (dateTo) {
    where.push('ec.incurred_date <= ?');
    params.push(dateTo);
  }

  const sql = `
    SELECT
      ec.*,
      u.name AS employee_name,
      u.employee_code,
      u.department AS employee_department,
      u.position AS employee_position,
      u.bank_name,
      u.bank_account_no,
      u.bank_account_name,
      approver.name AS approver_name,
      acc.name AS accounting_name,
      (SELECT COUNT(*) FROM attachments a WHERE a.claim_id = ec.id AND a.purpose != 'payment_slip') AS receipt_count,
      (SELECT COUNT(*) FROM expense_items ei WHERE ei.claim_id = ec.id) AS item_count
    FROM expense_claims ec
    JOIN users u ON u.id = ec.user_id
    LEFT JOIN users approver ON approver.id = ec.approved_by
    LEFT JOIN users acc ON acc.id = ec.accounting_reviewed_by
    WHERE ${where.join(' AND ')}
    ORDER BY ec.created_at DESC
    LIMIT 200
  `;

  const result = await c.env.DB.prepare(sql).bind(...params).all();
  return c.json({ claims: result.results });
});

// Export dataset (includes line items for real multi-sheet Excel export)
claimsRoutes.get('/export-data', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);

  const status = c.req.query('status') || '';
  const type = c.req.query('type') || '';
  const dateFrom = c.req.query('date_from') || '';
  const dateTo = c.req.query('date_to') || '';

  const where: string[] = ['1=1'];
  const params: (string | number)[] = [];

  if (user.role === 'employee') {
    where.push('ec.user_id = ?');
    params.push(user.id);
  } else if (user.role === 'manager') {
    where.push('(u.manager_id = ? OR ec.user_id = ?)');
    params.push(user.id, user.id);
  }

  if (status && status !== 'all') {
    where.push('ec.status = ?');
    params.push(status);
  }
  if (type && type !== 'all') {
    where.push('ec.expense_type = ?');
    params.push(type);
  }
  if (dateFrom) {
    where.push('ec.incurred_date >= ?');
    params.push(dateFrom);
  }
  if (dateTo) {
    where.push('ec.incurred_date <= ?');
    params.push(dateTo);
  }

  const claimsRes = await c.env.DB.prepare(
    `SELECT
       ec.*,
       u.name AS employee_name,
       u.employee_code,
       u.department AS employee_department,
       u.bank_name,
       u.bank_account_no,
       approver.name AS approver_name,
       acc.name AS accounting_name
     FROM expense_claims ec
     JOIN users u ON u.id = ec.user_id
     LEFT JOIN users approver ON approver.id = ec.approved_by
     LEFT JOIN users acc ON acc.id = ec.accounting_reviewed_by
     WHERE ${where.join(' AND ')}
     ORDER BY ec.incurred_date DESC, ec.claim_no DESC
     LIMIT 1000`
  )
    .bind(...params)
    .all();

  const itemsRes = await c.env.DB.prepare(
    `SELECT
       ei.*,
       ec.claim_no,
       ec.title AS claim_title,
       ec.expense_type,
       ec.status AS claim_status,
       u.employee_code,
       u.name AS employee_name,
       u.department AS employee_department
     FROM expense_items ei
     JOIN expense_claims ec ON ec.id = ei.claim_id
     JOIN users u ON u.id = ec.user_id
     WHERE ${where.join(' AND ')}
     ORDER BY ec.claim_no DESC, ei.sort_order ASC
     LIMIT 5000`
  )
    .bind(...params)
    .all();

  return c.json({
    claims: claimsRes.results,
    items: itemsRes.results,
    exported_at: new Date().toISOString(),
    exported_by: user.name,
  });
});

// Get single claim details
claimsRoutes.get('/:id', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);

  const id = c.req.param('id');
  const claim = await c.env.DB.prepare(
    `SELECT
       ec.*,
       u.name AS employee_name,
       u.employee_code,
       u.email AS employee_email,
       u.department AS employee_department,
       u.position AS employee_position,
       u.manager_id AS owner_manager_id,
       u.bank_name,
       u.bank_account_no,
       u.bank_account_name,
       approver.name AS approver_name,
       acc.name AS accounting_name
     FROM expense_claims ec
     JOIN users u ON u.id = ec.user_id
     LEFT JOIN users approver ON approver.id = ec.approved_by
     LEFT JOIN users acc ON acc.id = ec.accounting_reviewed_by
     WHERE ec.id = ?`
  )
    .bind(id)
    .first<Record<string, unknown>>();

  if (!claim) return c.json({ error: 'ไม่พบใบเบิกค่าใช้จ่าย' }, 404);

  if (!canViewClaim(user, String(claim.user_id), (claim.owner_manager_id as string | null) ?? null)) {
    return c.json({ error: 'คุณไม่มีสิทธิ์ดูรายการเบิกนี้' }, 403);
  }

  const [items, attachments, auditLogs] = await Promise.all([
    c.env.DB.prepare(`SELECT * FROM expense_items WHERE claim_id = ? ORDER BY sort_order ASC`)
      .bind(id)
      .all(),
    c.env.DB.prepare(
      `SELECT a.id, a.claim_id, a.uploaded_by, a.purpose, a.file_name, a.content_type, a.file_size, a.sha256_hash, a.created_at,
              u.name AS uploader_name
       FROM attachments a
       JOIN users u ON u.id = a.uploaded_by
       WHERE a.claim_id = ?
       ORDER BY a.created_at ASC`
    )
      .bind(id)
      .all(),
    c.env.DB.prepare(
      `SELECT al.*, u.name AS actor_name, u.role AS actor_role
       FROM audit_logs al
       LEFT JOIN users u ON u.id = al.actor_id
       WHERE al.claim_id = ?
       ORDER BY al.created_at DESC`
    )
      .bind(id)
      .all(),
  ]);

  return c.json({
    claim,
    items: items.results,
    attachments: attachments.results,
    audit_logs: auditLogs.results,
  });
});

// Create claim
claimsRoutes.post('/', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);

  const body = await c.req.json().catch(() => null);
  const parsed = claimPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'ข้อมูลใบเบิกไม่ครบถ้วนหรือรูปแบบไม่ถูกต้อง', details: parsed.error.flatten() }, 400);
  }

  const data = parsed.data;

  // Enforce accounting period lock date if set by Admin
  const lockSetting = await c.env.DB.prepare(
    `SELECT value FROM system_settings WHERE key = 'accounting_lock_date'`
  ).first<{ value: string }>();
  if (lockSetting?.value && data.incurred_date <= lockSetting.value) {
    return c.json(
      { error: `งวดบัญชีปิดถึงวันที่ ${lockSetting.value} แล้ว ไม่สามารถสร้างใบเบิกย้อนหลังได้` },
      400
    );
  }

  const claimId = generateId('clm');
  const claimNo = await nextClaimNo(c.env.DB);
  const now = new Date().toISOString();

  const normalizedItems = data.items.map((it, idx) => {
    const amount = roundMoney(it.quantity * it.unit_price);
    return {
      id: generateId('itm'),
      ...it,
      amount,
      sort_order: idx,
    };
  });

  const totalAmount = roundMoney(normalizedItems.reduce((sum, it) => sum + it.amount, 0));
  if (totalAmount <= 0) {
    return c.json({ error: 'ยอดรวมค่าใช้จ่ายต้องมากกว่า 0 บาท' }, 400);
  }

  const initialStatus: ClaimStatus = data.submit ? 'pending_approval' : 'draft';
  const submittedAt = data.submit ? now : null;

  const stmts: D1PreparedStatement[] = [
    c.env.DB.prepare(
      `INSERT INTO expense_claims (
         id, claim_no, user_id, title, expense_type, category, cost_center, description,
         incurred_date, total_amount, status, submitted_at, net_payable_amount,
         advance_due_date, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      claimId,
      claimNo,
      user.id,
      data.title.trim(),
      data.expense_type,
      data.category.trim(),
      data.cost_center.trim(),
      data.description.trim(),
      data.incurred_date,
      totalAmount,
      initialStatus,
      submittedAt,
      totalAmount,
      data.advance_due_date ?? null,
      now,
      now
    ),
  ];

  for (const it of normalizedItems) {
    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO expense_items
         (id, claim_id, item_date, category, description, merchant, quantity, unit_price, amount, vat_included, receipt_no, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        it.id,
        claimId,
        it.item_date,
        it.category.trim(),
        it.description.trim(),
        it.merchant.trim(),
        it.quantity,
        it.unit_price,
        it.amount,
        it.vat_included ? 1 : 0,
        it.receipt_no.trim(),
        it.sort_order
      )
    );
  }

  await c.env.DB.batch(stmts);

  await logAudit(
    c.env.DB,
    claimId,
    user.id,
    data.submit ? 'submit_claim' : 'create_draft',
    null,
    initialStatus,
    data.submit ? 'สร้างและส่งใบเบิกเพื่อขออนุมัติ' : 'บันทึกแบบร่างใบเบิก',
    getClientIp(c)
  );

  if (data.submit) {
    const notifyIds: string[] = [];
    if (user.manager_id) notifyIds.push(user.manager_id);
    const admins = await getRoleUserIds(c.env.DB, ['admin']);
    notifyIds.push(...admins.filter((aid) => aid !== user.id));
    c.executionCtx.waitUntil(
      sendPushToUsers(c.env, notifyIds, {
        title: `ใบเบิกรออนุมัติใหม่ ${claimNo}`,
        body: `${user.name} ส่งเบิก "${data.title.trim()}" ยอด ${totalAmount.toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท`,
        url: `/?claim=${claimId}`,
        tag: `claim-${claimId}`,
      })
    );
  }

  return c.json({ id: claimId, claim_no: claimNo, status: initialStatus, total_amount: totalAmount }, 201);
});

// Update claim (only owner while draft or revision_requested)
claimsRoutes.put('/:id', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);

  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(`SELECT * FROM expense_claims WHERE id = ?`)
    .bind(id)
    .first<{ id: string; user_id: string; status: ClaimStatus }>();

  if (!existing) return c.json({ error: 'ไม่พบใบเบิกค่าใช้จ่าย' }, 404);
  if (existing.user_id !== user.id && user.role !== 'admin') {
    return c.json({ error: 'คุณไม่มีสิทธิ์แก้ไขใบเบิกนี้' }, 403);
  }
  if (existing.status !== 'draft' && existing.status !== 'revision_requested') {
    return c.json({ error: 'สามารถแก้ไขได้เฉพาะใบเบิกสถานะแบบร่างหรือขอข้อมูลเพิ่มเติมเท่านั้น' }, 400);
  }

  const body = await c.req.json().catch(() => null);
  const parsed = claimPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'ข้อมูลใบเบิกไม่ครบถ้วนหรือรูปแบบไม่ถูกต้อง' }, 400);
  }

  const data = parsed.data;
  const now = new Date().toISOString();
  const normalizedItems = data.items.map((it, idx) => ({
    id: generateId('itm'),
    ...it,
    amount: roundMoney(it.quantity * it.unit_price),
    sort_order: idx,
  }));
  const totalAmount = roundMoney(normalizedItems.reduce((sum, it) => sum + it.amount, 0));
  if (totalAmount <= 0) {
    return c.json({ error: 'ยอดรวมค่าใช้จ่ายต้องมากกว่า 0 บาท' }, 400);
  }

  const nextStatus: ClaimStatus = data.submit ? 'pending_approval' : 'draft';

  const stmts: D1PreparedStatement[] = [
    c.env.DB.prepare(
      `UPDATE expense_claims
       SET title = ?, expense_type = ?, category = ?, cost_center = ?, description = ?,
           incurred_date = ?, total_amount = ?, net_payable_amount = ?, status = ?,
           submitted_at = COALESCE(?, submitted_at), rejection_reason = NULL,
           advance_due_date = ?, updated_at = ?
       WHERE id = ?`
    ).bind(
      data.title.trim(),
      data.expense_type,
      data.category.trim(),
      data.cost_center.trim(),
      data.description.trim(),
      data.incurred_date,
      totalAmount,
      totalAmount,
      nextStatus,
      data.submit ? now : null,
      data.expense_type === 'advance' ? data.advance_due_date ?? null : null,
      now,
      id
    ),
    c.env.DB.prepare(`DELETE FROM expense_items WHERE claim_id = ?`).bind(id),
  ];

  for (const it of normalizedItems) {
    stmts.push(
      c.env.DB.prepare(
        `INSERT INTO expense_items
         (id, claim_id, item_date, category, description, merchant, quantity, unit_price, amount, vat_included, receipt_no, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        it.id,
        id,
        it.item_date,
        it.category.trim(),
        it.description.trim(),
        it.merchant.trim(),
        it.quantity,
        it.unit_price,
        it.amount,
        it.vat_included ? 1 : 0,
        it.receipt_no.trim(),
        it.sort_order
      )
    );
  }

  await c.env.DB.batch(stmts);

  await logAudit(
    c.env.DB,
    id,
    user.id,
    data.submit ? 'resubmit_claim' : 'update_draft',
    existing.status,
    nextStatus,
    data.submit ? 'แก้ไขและส่งใบเบิกใหม่อีกครั้ง' : 'อัปเดตแบบร่างใบเบิก',
    getClientIp(c)
  );

  return c.json({ ok: true, status: nextStatus, total_amount: totalAmount });
});

// Delete claim (only owner draft)
claimsRoutes.delete('/:id', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);

  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(`SELECT id, user_id, status FROM expense_claims WHERE id = ?`)
    .bind(id)
    .first<{ id: string; user_id: string; status: ClaimStatus }>();

  if (!existing) return c.json({ error: 'ไม่พบใบเบิกค่าใช้จ่าย' }, 404);
  if (existing.user_id !== user.id && user.role !== 'admin') {
    return c.json({ error: 'ไม่มีสิทธิ์ลบรายการนี้' }, 403);
  }
  if (existing.status !== 'draft' && existing.status !== 'revision_requested') {
    return c.json({ error: 'ลบได้เฉพาะรายการสถานะแบบร่างหรือขอข้อมูลเพิ่มเติมเท่านั้น' }, 400);
  }

  // Delete R2 objects first
  const atts = await c.env.DB.prepare(`SELECT r2_key FROM attachments WHERE claim_id = ?`)
    .bind(id)
    .all<{ r2_key: string }>();
  for (const att of atts.results) {
    await c.env.RECEIPTS.delete(att.r2_key).catch(() => {});
  }

  await c.env.DB.prepare(`DELETE FROM expense_claims WHERE id = ?`).bind(id).run();
  return c.json({ ok: true });
});

// Manager decision: approve / reject / request_revision
claimsRoutes.post('/:id/decision', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);
  if (user.role !== 'manager' && user.role !== 'admin') {
    return c.json({ error: 'เฉพาะหัวหน้างานหรือผู้ดูแลระบบเท่านั้นที่สามารถอนุมัติได้' }, 403);
  }

  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = decisionSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'คำสั่งอนุมัติไม่ถูกต้อง' }, 400);
  }

  const claim = await c.env.DB.prepare(
    `SELECT ec.*, u.manager_id AS owner_manager_id
     FROM expense_claims ec
     JOIN users u ON u.id = ec.user_id
     WHERE ec.id = ?`
  )
    .bind(id)
    .first<{ id: string; user_id: string; status: ClaimStatus; owner_manager_id: string | null }>();

  if (!claim) return c.json({ error: 'ไม่พบใบเบิกค่าใช้จ่าย' }, 404);

  // Prevent self-approval unless admin
  if (claim.user_id === user.id && user.role !== 'admin') {
    return c.json({ error: 'ไม่สามารถอนุมัติใบเบิกของตนเองได้ เพื่อความปลอดภัยทางการเงิน' }, 403);
  }
  if (user.role === 'manager' && claim.owner_manager_id !== user.id) {
    return c.json({ error: 'ใบเบิกนี้ไม่อยู่ในสายบังคับบัญชาของคุณ' }, 403);
  }
  if (claim.status !== 'pending_approval') {
    return c.json({ error: 'รายการนี้ไม่อยู่ในสถานะรออนุมัติ' }, 400);
  }

  const { action, note } = parsed.data;
  if ((action === 'reject' || action === 'request_revision') && note.trim().length < 3) {
    return c.json({ error: 'กรุณาระบุเหตุผลประกอบการตีกลับหรือไม่อนุมัติ' }, 400);
  }

  const now = new Date().toISOString();
  let nextStatus: ClaimStatus;
  if (action === 'approve') {
    nextStatus = 'approved';
    await c.env.DB.prepare(
      `UPDATE expense_claims
       SET status = 'approved', approved_by = ?, approved_at = ?, rejection_reason = NULL, updated_at = ?
       WHERE id = ?`
    )
      .bind(user.id, now, now, id)
      .run();
  } else if (action === 'request_revision') {
    nextStatus = 'revision_requested';
    await c.env.DB.prepare(
      `UPDATE expense_claims
       SET status = 'revision_requested', rejection_reason = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(note.trim(), now, id)
      .run();
  } else {
    nextStatus = 'rejected';
    await c.env.DB.prepare(
      `UPDATE expense_claims
       SET status = 'rejected', approved_by = ?, approved_at = ?, rejection_reason = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(user.id, now, note.trim(), now, id)
      .run();
  }

  await logAudit(
    c.env.DB,
    id,
    user.id,
    `manager_${action}`,
    claim.status,
    nextStatus,
    note.trim() || (action === 'approve' ? 'หัวหน้างานอนุมัติรายการเบิก' : ''),
    getClientIp(c)
  );

  // Send Web Push notification to claim owner (and accounting on approval)
  if (action === 'approve') {
    const accIds = await getRoleUserIds(c.env.DB, ['accounting']);
    c.executionCtx.waitUntil(
      Promise.all([
        sendPushToUsers(c.env, [claim.user_id], {
          title: 'ใบเบิกของคุณได้รับการอนุมัติแล้ว',
          body: `${user.name} อนุมัติใบเบิกแล้ว และส่งต่อฝ่ายบัญชีเพื่อดำเนินการจ่ายเงิน`,
          url: `/?claim=${id}`,
          tag: `claim-${id}`,
        }),
        sendPushToUsers(c.env, accIds, {
          title: 'มีรายการเบิกผ่านอนุมัติรอตรวจสอบบัญชี',
          body: `หัวหน้างานอนุมัติใบเบิกเรียบร้อยแล้ว พร้อมตรวจสอบและตั้งรอจ่าย`,
          url: `/?claim=${id}`,
          tag: `claim-acc-${id}`,
        }),
      ])
    );
  } else {
    c.executionCtx.waitUntil(
      sendPushToUsers(c.env, [claim.user_id], {
        title: action === 'request_revision' ? 'ใบเบิกถูกส่งกลับขอข้อมูลเพิ่มเติม' : 'ใบเบิกไม่ได้รับการอนุมัติ',
        body: `${user.name}: ${note.trim()}`,
        url: `/?claim=${id}`,
        tag: `claim-${id}`,
      })
    );
  }

  return c.json({ ok: true, status: nextStatus });
});

// Accounting: verify & move to pending_payment
claimsRoutes.post('/:id/accounting/queue', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);
  if (user.role !== 'accounting' && user.role !== 'admin') {
    return c.json({ error: 'เฉพาะฝ่ายบัญชีหรือผู้ดูแลระบบเท่านั้น' }, 403);
  }

  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = accountingQueueSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'ข้อมูลตรวจสอบบัญชีไม่ถูกต้อง' }, 400);

  const claim = await c.env.DB.prepare(`SELECT id, user_id, claim_no, status, total_amount FROM expense_claims WHERE id = ?`)
    .bind(id)
    .first<{ id: string; user_id: string; claim_no: string; status: ClaimStatus; total_amount: number }>();

  if (!claim) return c.json({ error: 'ไม่พบใบเบิกค่าใช้จ่าย' }, 404);
  if (claim.status !== 'approved') {
    return c.json({ error: 'สามารถตั้งรอจ่ายได้เฉพาะรายการที่ผ่านการอนุมัติแล้วเท่านั้น' }, 400);
  }

  const wht = roundMoney(parsed.data.wht_amount);
  if (wht > claim.total_amount) {
    return c.json({ error: 'ยอดภาษีหัก ณ ที่จ่ายต้องไม่เกินยอดเบิกรวม' }, 400);
  }
  const netPayable = roundMoney(claim.total_amount - wht);
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `UPDATE expense_claims
     SET status = 'pending_payment', accounting_reviewed_by = ?, accounting_reviewed_at = ?,
         accounting_note = ?, wht_amount = ?, net_payable_amount = ?, payment_method = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(
      user.id,
      now,
      parsed.data.accounting_note.trim(),
      wht,
      netPayable,
      parsed.data.payment_method,
      now,
      id
    )
    .run();

  await logAudit(
    c.env.DB,
    id,
    user.id,
    'accounting_queue_payment',
    claim.status,
    'pending_payment',
    parsed.data.accounting_note.trim() || `ตรวจสอบเอกสารครบถ้วน ตั้งรอจ่ายสุทธิ ${netPayable.toFixed(2)} บาท`,
    getClientIp(c)
  );

  c.executionCtx.waitUntil(
    sendPushToUsers(c.env, [claim.user_id], {
      title: `ใบเบิก ${claim.claim_no} อยู่ระหว่างรอจ่ายเงิน`,
      body: `ฝ่ายบัญชีตรวจสอบเอกสารเรียบร้อยแล้ว ยอดโอนสุทธิ ${netPayable.toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท`,
      url: `/?claim=${id}`,
      tag: `claim-${id}`,
    })
  );

  return c.json({ ok: true, status: 'pending_payment', net_payable_amount: netPayable });
});

// Accounting: return to employee for revision (e.g., missing/invalid tax invoice)
claimsRoutes.post('/:id/accounting/return', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);
  if (user.role !== 'accounting' && user.role !== 'admin') {
    return c.json({ error: 'เฉพาะฝ่ายบัญชีหรือผู้ดูแลระบบเท่านั้น' }, 403);
  }

  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const note = typeof body?.note === 'string' ? body.note.trim() : '';
  if (note.length < 3) {
    return c.json({ error: 'กรุณาระบุเหตุผลในการส่งกลับแก้ไขเอกสาร' }, 400);
  }

  const claim = await c.env.DB.prepare(`SELECT id, status FROM expense_claims WHERE id = ?`)
    .bind(id)
    .first<{ id: string; status: ClaimStatus }>();

  if (!claim) return c.json({ error: 'ไม่พบใบเบิกค่าใช้จ่าย' }, 404);
  if (claim.status !== 'approved' && claim.status !== 'pending_payment') {
    return c.json({ error: 'ไม่สามารถส่งกลับรายการในสถานะนี้ได้' }, 400);
  }

  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `UPDATE expense_claims
     SET status = 'revision_requested', rejection_reason = ?, accounting_note = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(note, note, now, id)
    .run();

  await logAudit(
    c.env.DB,
    id,
    user.id,
    'accounting_return_revision',
    claim.status,
    'revision_requested',
    note,
    getClientIp(c)
  );

  return c.json({ ok: true, status: 'revision_requested' });
});

// Accounting: record payment -> paid
claimsRoutes.post('/:id/accounting/pay', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);
  if (user.role !== 'accounting' && user.role !== 'admin') {
    return c.json({ error: 'เฉพาะฝ่ายบัญชีหรือผู้ดูแลระบบเท่านั้น' }, 403);
  }

  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = recordPaymentSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'กรุณากรอกวันที่จ่าย ช่องทาง และเลขที่อ้างอิงการโอนให้ครบถ้วน' }, 400);
  }

  const claim = await c.env.DB.prepare(`SELECT id, user_id, claim_no, status, total_amount FROM expense_claims WHERE id = ?`)
    .bind(id)
    .first<{ id: string; user_id: string; claim_no: string; status: ClaimStatus; total_amount: number }>();

  if (!claim) return c.json({ error: 'ไม่พบใบเบิกค่าใช้จ่าย' }, 404);
  if (claim.status !== 'approved' && claim.status !== 'pending_payment') {
    return c.json({ error: 'บันทึกการจ่ายเงินได้เฉพาะรายการสถานะอนุมัติแล้วหรือรอจ่ายเท่านั้น' }, 400);
  }

  const wht = roundMoney(parsed.data.wht_amount);
  if (wht > claim.total_amount) {
    return c.json({ error: 'ยอดภาษีหัก ณ ที่จ่ายต้องไม่เกินยอดเบิกรวม' }, 400);
  }
  const netPayable = roundMoney(claim.total_amount - wht);
  const now = new Date().toISOString();

  await c.env.DB.prepare(
    `UPDATE expense_claims
     SET status = 'paid',
         accounting_reviewed_by = COALESCE(accounting_reviewed_by, ?),
         accounting_reviewed_at = COALESCE(accounting_reviewed_at, ?),
         accounting_note = CASE WHEN ? != '' THEN ? ELSE accounting_note END,
         wht_amount = ?,
         net_payable_amount = ?,
         payment_date = ?,
         payment_method = ?,
         payment_reference = ?,
         updated_at = ?
     WHERE id = ?`
  )
    .bind(
      user.id,
      now,
      parsed.data.accounting_note.trim(),
      parsed.data.accounting_note.trim(),
      wht,
      netPayable,
      parsed.data.payment_date,
      parsed.data.payment_method,
      parsed.data.payment_reference.trim(),
      now,
      id
    )
    .run();

  await logAudit(
    c.env.DB,
    id,
    user.id,
    'record_payment',
    claim.status,
    'paid',
    `บันทึกการจ่ายเงินสุทธิ ${netPayable.toFixed(2)} บาท เลขที่อ้างอิง ${parsed.data.payment_reference.trim()}`,
    getClientIp(c)
  );

  c.executionCtx.waitUntil(
    sendPushToUsers(c.env, [claim.user_id], {
      title: `โอนจ่ายเงินเรียบร้อยแล้ว (${claim.claim_no})`,
      body: `ยอดโอนสุทธิ ${netPayable.toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท อ้างอิง ${parsed.data.payment_reference.trim()}`,
      url: `/?claim=${id}`,
      tag: `claim-${id}`,
    })
  );

  return c.json({ ok: true, status: 'paid', net_payable_amount: netPayable });
});
