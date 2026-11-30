import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { Env, AppVariables, AuthUser } from './types';
import { parseCookie, SESSION_COOKIE_NAME, sha256Hex } from './security';
import { ensureSeeded } from './seed';
import { authRoutes } from './routes/auth';
import { claimsRoutes } from './routes/claims';
import { attachmentsRoutes } from './routes/attachments';
import { adminRoutes } from './routes/admin';
import { masterRoutes } from './routes/master';
import { pushRoutes } from './routes/push';
import { ocrRoutes } from './routes/ocr';

const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();

// 1. Security Headers Middleware
app.use('*', async (c, next) => {
  await next();
  if (c.req.path.startsWith('/api/')) c.header('Cache-Control', 'no-store');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Permissions-Policy', 'geolocation=(), microphone=(), payment=()');
  if (!c.res.headers.has('Content-Security-Policy')) {
    c.header(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
    );
  }
});

// 2. CSRF Same-Origin Check for all state-mutating API calls
app.use('/api/*', async (c, next) => {
  const method = c.req.method.toUpperCase();
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const origin = c.req.header('Origin');
    if (origin) {
      const expectedOrigin = new URL(c.req.url).origin;
      if (origin !== expectedOrigin) {
        return c.json({ error: 'Origin ไม่ถูกต้อง (CSRF Protection)' }, 403);
      }
    }
  }
  await next();
});

app.use('/api/*', async (c, next) => {
  const host = new URL(c.req.url).hostname;
  const local = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  const mode = c.env.APP_MODE === 'public-demo' ? 'public-demo'
    : c.env.APP_MODE === 'local-demo' && local ? 'local-demo' : 'self-hosted';
  c.set('appMode', mode);

  if (mode === 'public-demo') {
    const ip = c.req.header('CF-Connecting-IP') || 'unknown';
    const login = c.req.method === 'POST' && c.req.path === '/api/auth/login';
    const apiLimiter = c.env.DEMO_API_LIMIT;
    const loginLimiter = c.env.DEMO_LOGIN_LIMIT;
    if (!apiLimiter || !loginLimiter) {
      return c.json({ error: 'เดโมไม่พร้อมใช้งานชั่วคราว' }, 503);
    }
    const apiAccess = await apiLimiter.limit({ key: ip });
    if (!apiAccess.success || (login && !(await loginLimiter.limit({ key: ip })).success)) {
      c.header('Retry-After', '60');
      return c.json({ error: 'คำขอเดโมถี่เกินไป กรุณารอ 1 นาที' }, 429);
    }
    const logout = c.req.method === 'POST' && c.req.path === '/api/auth/logout';
    if (c.req.path.startsWith('/api/attachments/') ||
        (!login && !logout && c.req.method !== 'GET' && c.req.method !== 'HEAD')) {
      return c.json({ error: 'เดโมสาธารณะเปิดให้อ่านข้อมูลตัวอย่างเท่านั้น' }, 403);
    }
  }

  const maxSize = c.req.path === '/api/ocr/receipt' ? 7 * 1024 * 1024
    : /^\/api\/claims\/[^/]+\/attachments$/.test(c.req.path) ? 11 * 1024 * 1024
    : 128 * 1024;
  return bodyLimit({
    maxSize,
    onError: (ctx) => ctx.json({ error: 'ข้อมูลที่ส่งมีขนาดเกินกำหนด' }, 413),
  })(c, next);
});

app.get('/api/health', (c) =>
  c.json({ ok: true, service: 'ClearSlip API', mode: c.get('appMode'), timestamp: new Date().toISOString() })
);

// Resolve the session after enforcing demo restrictions and request size limits.
app.use('/api/*', async (c, next) => {
  if (c.get('appMode') !== 'self-hosted') await ensureSeeded(c.env.DB);

  c.set('user', null);
  c.set('sessionTokenHash', null);

  const rawToken = parseCookie(c.req.header('Cookie'), SESSION_COOKIE_NAME);
  if (rawToken) {
    const tokenHash = await sha256Hex(rawToken);
    const now = new Date().toISOString();
    const row = await c.env.DB.prepare(
      `SELECT u.id, u.employee_code, u.email, u.name, u.department, u.position, u.role, u.manager_id,
              u.bank_name, u.bank_account_no, u.bank_account_name, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND u.is_active = 1`
    )
      .bind(tokenHash)
      .first<AuthUser & { expires_at: string }>();

    if (row) {
      if (row.expires_at > now) {
        c.set('user', {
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
        });
        c.set('sessionTokenHash', tokenHash);
      } else {
        await c.env.DB.prepare(`DELETE FROM sessions WHERE token_hash = ?`).bind(tokenHash).run();
      }
    }
  }

  await next();
});

// Mount API routes
app.route('/api/auth', authRoutes);
app.route('/api/claims', claimsRoutes);
app.route('/api/master', masterRoutes);
app.route('/api/push', pushRoutes);
app.route('/api/ocr', ocrRoutes);
app.route('/api', attachmentsRoutes);
app.route('/api', adminRoutes);

app.all('/api/*', (c) => c.json({ error: 'ไม่พบ API endpoint ที่ร้องขอ' }, 404));

// Fallback to Cloudflare Static Assets (SPA)
app.all('*', async (c) => {
  return c.env.ASSETS.fetch(c.req.raw);
});

export default app;
