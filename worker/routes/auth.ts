import { Hono } from 'hono';
import { z } from 'zod';
import type { Env, AppVariables, AuthUser } from '../types';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  checkRateLimit,
  clearRateLimit,
  createSession,
  getClientIp,
  hashPassword,
  timingSafeEqual,
  verifyPassword,
} from '../security';

export const authRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

const loginSchema = z.object({
  email: z.string().email().max(150),
  password: z.string().min(6).max(128),
});

const profileUpdateSchema = z.object({
  name: z.string().min(2).max(100),
  bank_name: z.string().max(100),
  bank_account_no: z.string().max(40),
  bank_account_name: z.string().max(120),
});

const changePasswordSchema = z.object({
  current_password: z.string().min(6).max(128),
  new_password: z.string().min(8).max(128),
});

authRoutes.post('/login', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'กรุณากรอกอีเมลและรหัสผ่านให้ถูกต้อง' }, 400);
  }

  const email = parsed.data.email.trim().toLowerCase();
  const mode = c.get('appMode');
  const ip = getClientIp(c);
  const rateKey = `login:${ip}:${email}`;
  const publicDemo = mode === 'public-demo';
  const limit = publicDemo
    ? await checkRateLimit(c.env.DB, 'demo:login', 500, 24 * 60 * 60 * 1000)
    : await checkRateLimit(c.env.DB, rateKey, 10, 15 * 60 * 1000);
  if (!limit.allowed) {
    c.header('Retry-After', String(limit.retryAfterSec));
    return c.json(
      { error: `พยายามเข้าสู่ระบบเกินกำหนด กรุณารออีก ${limit.retryAfterSec} วินาที` },
      429
    );
  }

  const bootstrapEmail = c.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  const bootstrapPassword = c.env.BOOTSTRAP_ADMIN_PASSWORD;
  if (mode === 'self-hosted' && email === bootstrapEmail &&
      bootstrapPassword && bootstrapPassword.length >= 16 &&
      timingSafeEqual(parsed.data.password, bootstrapPassword)) {
    const existingUser = await c.env.DB.prepare('SELECT id FROM users LIMIT 1').first();
    if (!existingUser) {
      const password = await hashPassword(bootstrapPassword);
      await c.env.DB.prepare(`INSERT INTO users
          (id, employee_code, email, name, department, position, role, password_hash, password_salt)
          SELECT 'usr_admin', 'ADMIN-001', ?, 'ผู้ดูแลระบบ', '', '', 'admin', ?, ?
          WHERE NOT EXISTS (SELECT 1 FROM users)`)
        .bind(email, password.hash, password.salt)
        .run();
    }
  }

  const row = await c.env.DB.prepare(
    `SELECT id, employee_code, email, name, department, position, role, manager_id,
            bank_name, bank_account_no, bank_account_name, password_hash, password_salt, is_active
     FROM users WHERE lower(email) = ?`
  )
    .bind(email)
    .first<AuthUser & { password_hash: string; password_salt: string; is_active: number }>();

  if (!row || !row.is_active) {
    return c.json({ error: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' }, 401);
  }

  const valid = await verifyPassword(parsed.data.password, row.password_hash, row.password_salt);
  if (!valid) {
    return c.json({ error: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' }, 401);
  }

  if (publicDemo) {
    await c.env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?')
      .bind(new Date().toISOString()).run();
  } else {
    await clearRateLimit(c.env.DB, rateKey);
  }

  const { rawToken } = await createSession(
    c.env.DB,
    row.id,
    publicDemo ? null : ip,
    publicDemo ? null : c.req.header('User-Agent') ?? null,
    publicDemo ? 15 * 60 : undefined
  );

  const isSecure = new URL(c.req.url).protocol === 'https:';
  c.header('Set-Cookie', buildSessionCookie(rawToken, isSecure, publicDemo ? 15 * 60 : undefined));

  const user: AuthUser = {
    id: row.id,
    employee_code: row.employee_code,
    email: row.email,
    name: row.name,
    department: row.department,
    position: row.position,
    role: row.role,
    manager_id: row.manager_id,
    bank_name: row.bank_name,
    bank_account_no: row.bank_account_no,
    bank_account_name: row.bank_account_name,
  };

  return c.json({ user });
});

authRoutes.post('/logout', async (c) => {
  const tokenHash = c.get('sessionTokenHash');
  if (tokenHash) {
    await c.env.DB.prepare(`DELETE FROM sessions WHERE token_hash = ?`).bind(tokenHash).run();
  }
  const isSecure = new URL(c.req.url).protocol === 'https:';
  c.header('Set-Cookie', buildClearSessionCookie(isSecure));
  return c.json({ ok: true });
});

authRoutes.get('/me', async (c) => {
  return c.json({ user: c.get('user'), mode: c.get('appMode') });
});

authRoutes.patch('/profile', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);

  const body = await c.req.json().catch(() => null);
  const parsed = profileUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'ข้อมูลโปรไฟล์ไม่ถูกต้อง' }, 400);
  }

  await c.env.DB.prepare(
    `UPDATE users
     SET name = ?, bank_name = ?, bank_account_no = ?, bank_account_name = ?
     WHERE id = ?`
  )
    .bind(
      parsed.data.name.trim(),
      parsed.data.bank_name.trim(),
      parsed.data.bank_account_no.trim(),
      parsed.data.bank_account_name.trim(),
      user.id
    )
    .run();

  const updated = await c.env.DB.prepare(
    `SELECT id, employee_code, email, name, department, position, role, manager_id,
            bank_name, bank_account_no, bank_account_name
     FROM users WHERE id = ?`
  )
    .bind(user.id)
    .first<AuthUser>();

  return c.json({ user: updated });
});

authRoutes.post('/change-password', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);

  const body = await c.req.json().catch(() => null);
  const parsed = changePasswordSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'รหัสผ่านใหม่ต้องมีความยาวอย่างน้อย 8 ตัวอักษร' }, 400);
  }

  const row = await c.env.DB.prepare(
    `SELECT password_hash, password_salt FROM users WHERE id = ?`
  )
    .bind(user.id)
    .first<{ password_hash: string; password_salt: string }>();

  if (!row) return c.json({ error: 'ไม่พบผู้ใช้งาน' }, 404);

  const ok = await verifyPassword(parsed.data.current_password, row.password_hash, row.password_salt);
  if (!ok) {
    return c.json({ error: 'รหัสผ่านปัจจุบันไม่ถูกต้อง' }, 400);
  }

  const { hash, salt } = await hashPassword(parsed.data.new_password);
  await c.env.DB.prepare(`UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?`)
    .bind(hash, salt, user.id)
    .run();

  // Revoke other active sessions for this user
  const currentHash = c.get('sessionTokenHash');
  if (currentHash) {
    await c.env.DB.prepare(`DELETE FROM sessions WHERE user_id = ? AND token_hash != ?`)
      .bind(user.id, currentHash)
      .run();
  }

  return c.json({ ok: true });
});
