import { Hono } from 'hono';
import type { Env, AppVariables } from '../types';

export const adminRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

// Dashboard KPIs and navigation badges scoped to user role
adminRoutes.get('/dashboard', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);

  const scopeWhere =
    user.role === 'employee'
      ? 'ec.user_id = ?'
      : user.role === 'manager'
        ? '(u.manager_id = ? OR ec.user_id = ?)'
        : '1=1';

  const scopeParams =
    user.role === 'employee' ? [user.id] : user.role === 'manager' ? [user.id, user.id] : [];

  const [summaryRows, typeRows, recentRows, pendingApproveCount, accountingQueueCount] = await Promise.all([
    c.env.DB.prepare(
      `SELECT ec.status, COUNT(*) AS cnt, COALESCE(SUM(ec.total_amount), 0) AS total
       FROM expense_claims ec
       JOIN users u ON u.id = ec.user_id
       WHERE ${scopeWhere}
       GROUP BY ec.status`
    )
      .bind(...scopeParams)
      .all<{ status: string; cnt: number; total: number }>(),

    c.env.DB.prepare(
      `SELECT ec.expense_type, COUNT(*) AS cnt, COALESCE(SUM(ec.total_amount), 0) AS total
       FROM expense_claims ec
       JOIN users u ON u.id = ec.user_id
       WHERE ${scopeWhere} AND ec.status NOT IN ('rejected', 'draft')
       GROUP BY ec.expense_type`
    )
      .bind(...scopeParams)
      .all<{ expense_type: string; cnt: number; total: number }>(),

    c.env.DB.prepare(
      `SELECT ec.id, ec.claim_no, ec.title, ec.expense_type, ec.total_amount, ec.status, ec.incurred_date, ec.created_at,
              u.name AS employee_name, u.department AS employee_department
       FROM expense_claims ec
       JOIN users u ON u.id = ec.user_id
       WHERE ${scopeWhere}
       ORDER BY ec.updated_at DESC
       LIMIT 8`
    )
      .bind(...scopeParams)
      .all(),

    user.role === 'manager'
      ? c.env.DB.prepare(
          `SELECT COUNT(*) AS cnt FROM expense_claims ec JOIN users u ON u.id = ec.user_id
           WHERE u.manager_id = ? AND ec.status = 'pending_approval'`
        )
          .bind(user.id)
          .first<{ cnt: number }>()
      : user.role === 'admin'
        ? c.env.DB.prepare(`SELECT COUNT(*) AS cnt FROM expense_claims WHERE status = 'pending_approval'`).first<{
            cnt: number;
          }>()
        : Promise.resolve({ cnt: 0 }),

    user.role === 'accounting' || user.role === 'admin'
      ? c.env.DB.prepare(
          `SELECT COUNT(*) AS cnt FROM expense_claims WHERE status IN ('approved', 'pending_payment')`
        ).first<{ cnt: number }>()
      : Promise.resolve({ cnt: 0 }),
  ]);

  const byStatus: Record<string, { count: number; total: number }> = {};
  for (const r of summaryRows.results) {
    byStatus[r.status] = { count: r.cnt, total: r.total };
  }

  return c.json({
    by_status: byStatus,
    by_type: typeRows.results,
    recent_claims: recentRows.results,
    badges: {
      pending_approval: pendingApproveCount?.cnt ?? 0,
      accounting_queue: accountingQueueCount?.cnt ?? 0,
    },
  });
});

// Directory of users (for admin/accounting/manager)
adminRoutes.get('/users', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);
  if (user.role === 'employee') {
    return c.json({ error: 'ไม่มีสิทธิ์เข้าถึงรายชื่อพนักงาน' }, 403);
  }

  const res = await c.env.DB.prepare(
    `SELECT u.id, u.employee_code, u.email, u.name, u.department, u.position, u.role,
            u.bank_name, u.bank_account_no, u.is_active, m.name AS manager_name
     FROM users u
     LEFT JOIN users m ON m.id = u.manager_id
     ORDER BY u.employee_code ASC`
  ).all();

  return c.json({ users: res.results });
});

// Recent security & workflow audit logs (admin/accounting)
adminRoutes.get('/audit-logs', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);
  if (user.role !== 'admin' && user.role !== 'accounting') {
    return c.json({ error: 'ไม่มีสิทธิ์เข้าถึงบันทึกการตรวจสอบระบบ' }, 403);
  }

  const res = await c.env.DB.prepare(
    `SELECT al.*, u.name AS actor_name, u.role AS actor_role, ec.claim_no
     FROM audit_logs al
     LEFT JOIN users u ON u.id = al.actor_id
     LEFT JOIN expense_claims ec ON ec.id = al.claim_id
     ORDER BY al.created_at DESC
     LIMIT 60`
  ).all();

  return c.json({ logs: res.results });
});
