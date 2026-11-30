import type { Env } from './types';

function b64UrlEncode(bytes: Uint8Array): string {
  let str = '';
  for (let i = 0; i < bytes.length; i++) str += String.fromCharCode(bytes[i]);
  return btoa(str).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function b64UrlDecode(str: string): Uint8Array<ArrayBuffer> {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
  const bin = atob(padded);
  const buf = new ArrayBuffer(bin.length);
  const out = new Uint8Array(buf);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = arrays.reduce((sum, a) => sum + a.length, 0);
  const buf = new ArrayBuffer(total);
  const out = new Uint8Array(buf);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

async function hkdf(
  salt: Uint8Array,
  ikm: Uint8Array,
  info: Uint8Array,
  length: number
): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey('raw', ikm as BufferSource, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: salt as BufferSource,
      info: info as BufferSource,
    },
    key,
    length * 8
  );
  return new Uint8Array(bits);
}

async function createVapidHeader(
  endpoint: string,
  subject: string,
  publicKeyB64Url: string,
  privateJwkJson: string
): Promise<string> {
  const origin = new URL(endpoint).origin;
  const header = b64UrlEncode(new TextEncoder().encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const exp = Math.floor(Date.now() / 1000) + 12 * 60 * 60;
  const claims = b64UrlEncode(
    new TextEncoder().encode(JSON.stringify({ aud: origin, exp, sub: subject }))
  );
  const unsigned = `${header}.${claims}`;

  const jwk = JSON.parse(privateJwkJson) as JsonWebKey;
  const signingKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );

  const sig = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    signingKey,
    new TextEncoder().encode(unsigned)
  );

  const jwt = `${unsigned}.${b64UrlEncode(new Uint8Array(sig))}`;
  return `vapid t=${jwt}, k=${publicKeyB64Url}`;
}

async function encryptAes128Gcm(
  plaintext: string,
  p256dhB64Url: string,
  authB64Url: string
): Promise<Uint8Array<ArrayBuffer>> {
  const uaPublic = b64UrlDecode(p256dhB64Url);
  const authSecret = b64UrlDecode(authB64Url);

  const subscriberKey = await crypto.subtle.importKey(
    'raw',
    uaPublic,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const localPair = (await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  )) as CryptoKeyPair;

  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', localPair.publicKey));
  const sharedSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: subscriberKey },
      localPair.privateKey,
      256
    )
  );

  const keyInfo = concatBytes(
    new TextEncoder().encode('WebPush: info\0'),
    uaPublic,
    asPublic
  );
  const ikm = await hkdf(authSecret, sharedSecret, keyInfo, 32);

  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);

  const cek = await hkdf(salt, ikm, new TextEncoder().encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, new TextEncoder().encode('Content-Encoding: nonce\0'), 12);

  const aesKey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const padded = concatBytes(new TextEncoder().encode(plaintext), new Uint8Array([2]));

  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, padded)
  );

  const recordSize = new Uint8Array(4);
  new DataView(recordSize.buffer).setUint32(0, 4096, false);

  return concatBytes(salt, recordSize, new Uint8Array([asPublic.length]), asPublic, encrypted);
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export function isSupportedPushEndpoint(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.port && !url.username && !url.password &&
      (['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'].includes(url.hostname) ||
        url.hostname.endsWith('.notify.windows.com'));
  } catch {
    return false;
  }
}

export async function sendPushToUsers(
  env: Env,
  userIds: string[],
  payload: PushPayload
): Promise<{ sent: number; failed: number }> {
  const { VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_JWK } = env;
  if (!VAPID_SUBJECT || !VAPID_PRIVATE_JWK || !VAPID_PUBLIC_KEY || userIds.length === 0) {
    return { sent: 0, failed: 0 };
  }

  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return { sent: 0, failed: 0 };

  const placeholders = uniqueIds.map(() => '?').join(',');
  const subs = await env.DB.prepare(
    `SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id IN (${placeholders})`
  )
    .bind(...uniqueIds)
    .all<{ id: string; endpoint: string; p256dh: string; auth: string }>();

  let sent = 0;
  let failed = 0;
  const bodyJson = JSON.stringify(payload);

  await Promise.all(
    subs.results.map(async (sub) => {
      if (!isSupportedPushEndpoint(sub.endpoint)) {
        failed++;
        return;
      }
      try {
        const [authHeader, encryptedBody] = await Promise.all([
          createVapidHeader(sub.endpoint, VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_JWK),
          encryptAes128Gcm(bodyJson, sub.p256dh, sub.auth),
        ]);

        const res = await fetch(sub.endpoint, {
          method: 'POST',
          redirect: 'error',
          headers: {
            Authorization: authHeader,
            'Content-Encoding': 'aes128gcm',
            'Content-Type': 'application/octet-stream',
            TTL: '86400',
            Urgency: 'normal',
          },
          body: encryptedBody,
        });

        if (res.status === 404 || res.status === 410) {
          await env.DB.prepare(`DELETE FROM push_subscriptions WHERE id = ?`).bind(sub.id).run();
          failed++;
        } else if (res.ok) {
          sent++;
        } else {
          failed++;
        }
      } catch {
        failed++;
      }
    })
  );

  return { sent, failed };
}
