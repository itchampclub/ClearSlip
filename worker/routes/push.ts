import { Hono } from 'hono';
import { z } from 'zod';
import type { Env, AppVariables } from '../types';
import { generateId } from '../security';
import { isSupportedPushEndpoint, sendPushToUsers } from '../push';

export const pushRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

const subscribeSchema = z.object({
  endpoint: z.string().max(1000).refine(isSupportedPushEndpoint),
  keys: z.object({
    p256dh: z.string().min(20).max(300),
    auth: z.string().min(10).max(120),
  }),
});

pushRoutes.get('/vapid-public-key', (c) => {
  return c.json({
    publicKey: c.env.VAPID_PUBLIC_KEY || '',
    enabled: Boolean(c.env.VAPID_SUBJECT && c.env.VAPID_PUBLIC_KEY && c.env.VAPID_PRIVATE_JWK),
  });
});

pushRoutes.get('/status', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);

  const rows = await c.env.DB.prepare(
    `SELECT id, endpoint, user_agent, created_at FROM push_subscriptions WHERE user_id = ? ORDER BY created_at DESC`
  )
    .bind(user.id)
    .all();

  return c.json({
    count: rows.results.length,
    subscriptions: rows.results,
  });
});

pushRoutes.post('/subscribe', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);

  const body = await c.req.json().catch(() => null);
  const parsed = subscribeSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'ข้อมูล Push Subscription ไม่ถูกต้อง' }, 400);
  }

  const ua = (c.req.header('User-Agent') || '').slice(0, 200);
  await c.env.DB.prepare(
    `INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(endpoint) DO UPDATE SET
       user_id = excluded.user_id,
       p256dh = excluded.p256dh,
       auth = excluded.auth,
       user_agent = excluded.user_agent`
  )
    .bind(
      generateId('psh'),
      user.id,
      parsed.data.endpoint,
      parsed.data.keys.p256dh,
      parsed.data.keys.auth,
      ua
    )
    .run();

  return c.json({ ok: true });
});

pushRoutes.post('/unsubscribe', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);

  const body = await c.req.json().catch(() => null);
  const endpoint = typeof body?.endpoint === 'string' ? body.endpoint : '';
  if (endpoint) {
    await c.env.DB.prepare(`DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?`)
      .bind(user.id, endpoint)
      .run();
  } else {
    await c.env.DB.prepare(`DELETE FROM push_subscriptions WHERE user_id = ?`)
      .bind(user.id)
      .run();
  }

  return c.json({ ok: true });
});

pushRoutes.post('/test', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);

  const result = await sendPushToUsers(c.env, [user.id], {
    title: 'ClearSlip — ทดสอบการแจ้งเตือนสำเร็จ',
    body: `สวัสดีคุณ${user.name} อุปกรณ์นี้พร้อมรับการแจ้งเตือนสถานะใบเบิกแล้ว`,
    url: '/',
    tag: 'clearslip-test',
  });

  if (result.sent === 0) {
    return c.json(
      { error: 'ไม่พบอุปกรณ์ที่ลงทะเบียนรับแจ้งเตือน หรือการส่งไม่สำเร็จ กรุณากดเปิดแจ้งเตือนใหม่อีกครั้ง' },
      400
    );
  }

  return c.json({ ok: true, sent: result.sent });
});
