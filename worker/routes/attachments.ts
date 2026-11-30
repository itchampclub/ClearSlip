import { Hono } from 'hono';
import type { Env, AppVariables, ClaimStatus } from '../types';
import {
  detectSafeFileType,
  generateId,
  getClientIp,
  sanitizeFilename,
  sha256Hex,
} from '../security';
import { canViewClaim } from './claims';

export const attachmentsRoutes = new Hono<{ Bindings: Env; Variables: AppVariables }>();

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

// Upload receipt, supporting document, or payment slip to private R2 bucket
attachmentsRoutes.post('/claims/:claimId/attachments', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);

  const claimId = c.req.param('claimId');
  const claim = await c.env.DB.prepare(
    `SELECT ec.id, ec.user_id, ec.status, u.manager_id AS owner_manager_id
     FROM expense_claims ec
     JOIN users u ON u.id = ec.user_id
     WHERE ec.id = ?`
  )
    .bind(claimId)
    .first<{ id: string; user_id: string; status: ClaimStatus; owner_manager_id: string | null }>();

  if (!claim) return c.json({ error: 'ไม่พบใบเบิกค่าใช้จ่าย' }, 404);

  const formData = await c.req.formData().catch(() => null);
  if (!formData) return c.json({ error: 'ไม่พบไฟล์ที่อัปโหลด' }, 400);

  const file = formData.get('file');
  const purposeRaw = String(formData.get('purpose') || 'receipt');
  const purpose: 'receipt' | 'payment_slip' | 'supporting' =
    purposeRaw === 'payment_slip' || purposeRaw === 'supporting' ? purposeRaw : 'receipt';

  // Authorization check by purpose
  if (purpose === 'payment_slip') {
    if (user.role !== 'accounting' && user.role !== 'admin') {
      return c.json({ error: 'เฉพาะฝ่ายบัญชีเท่านั้นที่แนบสลิปการโอนเงินได้' }, 403);
    }
  } else {
    const isOwner = claim.user_id === user.id;
    const isPrivileged = user.role === 'accounting' || user.role === 'admin';
    if (!isOwner && !isPrivileged) {
      return c.json({ error: 'ไม่มีสิทธิ์แนบเอกสารในใบเบิกนี้' }, 403);
    }
    if (isOwner && !isPrivileged && !['draft', 'pending_approval', 'revision_requested'].includes(claim.status)) {
      return c.json({ error: 'ไม่สามารถแนบเอกสารเพิ่มเติมในสถานะนี้ได้' }, 400);
    }
  }

  if (!(file instanceof File)) {
    return c.json({ error: 'รูปแบบไฟล์ไม่ถูกต้อง' }, 400);
  }
  if (file.size === 0 || file.size > MAX_FILE_BYTES) {
    return c.json({ error: 'ขนาดไฟล์ต้องไม่เกิน 10 MB' }, 400);
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const detected = detectSafeFileType(bytes);
  if (!detected) {
    return c.json(
      { error: 'รองรับเฉพาะไฟล์รูปภาพ (JPG, PNG, WebP) และเอกสาร PDF เท่านั้น' },
      400
    );
  }

  const hash = await sha256Hex(bytes);
  const attId = generateId('att');
  const safeName = sanitizeFilename(file.name);
  const r2Key = `claims/${claimId}/${attId}.${detected.ext}`;

  await c.env.RECEIPTS.put(r2Key, buffer, {
    httpMetadata: {
      contentType: detected.mime,
    },
    customMetadata: {
      claimId,
      uploadedBy: user.id,
      purpose,
      sha256: hash,
    },
  });

  await c.env.DB.prepare(
    `INSERT INTO attachments (id, claim_id, uploaded_by, purpose, file_name, content_type, file_size, r2_key, sha256_hash)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(attId, claimId, user.id, purpose, safeName, detected.mime, file.size, r2Key, hash)
    .run();

  await c.env.DB.prepare(
    `INSERT INTO audit_logs (id, claim_id, actor_id, action, note, ip_address)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(
      generateId('aud'),
      claimId,
      user.id,
      purpose === 'payment_slip' ? 'upload_payment_slip' : 'upload_receipt',
      `แนบไฟล์เอกสาร ${safeName}`,
      getClientIp(c)
    )
    .run();

  return c.json(
    {
      attachment: {
        id: attId,
        claim_id: claimId,
        uploaded_by: user.id,
        uploader_name: user.name,
        purpose,
        file_name: safeName,
        content_type: detected.mime,
        file_size: file.size,
        sha256_hash: hash,
        created_at: new Date().toISOString(),
      },
    },
    201
  );
});

// Stream private attachment from R2 after strict RBAC verification
attachmentsRoutes.get('/attachments/:id', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);

  const id = c.req.param('id');
  const row = await c.env.DB.prepare(
    `SELECT a.*, ec.user_id AS claim_user_id, u.manager_id AS owner_manager_id
     FROM attachments a
     JOIN expense_claims ec ON ec.id = a.claim_id
     JOIN users u ON u.id = ec.user_id
     WHERE a.id = ?`
  )
    .bind(id)
    .first<{
      id: string;
      file_name: string;
      content_type: string;
      r2_key: string;
      claim_user_id: string;
      owner_manager_id: string | null;
    }>();

  if (!row) return c.json({ error: 'ไม่พบไฟล์เอกสาร' }, 404);
  if (!canViewClaim(user, row.claim_user_id, row.owner_manager_id)) {
    return c.json({ error: 'ไม่มีสิทธิ์เข้าถึงเอกสารนี้' }, 403);
  }

  const obj = await c.env.RECEIPTS.get(row.r2_key);
  if (!obj) return c.json({ error: 'ไม่พบไฟล์ในระบบจัดเก็บ' }, 404);

  const download = c.req.query('download') === '1';
  const disposition = download ? 'attachment' : 'inline';

  return new Response(obj.body, {
    headers: {
      'Content-Type': row.content_type,
      'Content-Disposition': `${disposition}; filename*=UTF-8''${encodeURIComponent(row.file_name)}`,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'private, max-age=3600',
    },
  });
});

// Delete attachment
attachmentsRoutes.delete('/attachments/:id', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);

  const id = c.req.param('id');
  const row = await c.env.DB.prepare(
    `SELECT a.id, a.r2_key, a.uploaded_by, a.claim_id, ec.status
     FROM attachments a
     JOIN expense_claims ec ON ec.id = a.claim_id
     WHERE a.id = ?`
  )
    .bind(id)
    .first<{ id: string; r2_key: string; uploaded_by: string; claim_id: string; status: ClaimStatus }>();

  if (!row) return c.json({ error: 'ไม่พบไฟล์เอกสาร' }, 404);
  const canDelete =
    user.role === 'admin' ||
    (row.uploaded_by === user.id && ['draft', 'revision_requested', 'pending_approval'].includes(row.status));

  if (!canDelete) {
    return c.json({ error: 'ไม่สามารถลบไฟล์เอกสารในสถานะนี้ได้' }, 403);
  }

  await c.env.RECEIPTS.delete(row.r2_key).catch(() => {});
  await c.env.DB.prepare(`DELETE FROM attachments WHERE id = ?`).bind(id).run();
  return c.json({ ok: true });
});
