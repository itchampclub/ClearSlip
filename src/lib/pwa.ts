import { apiRequest } from './api';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function isIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  } catch {
    return null;
  }
}

export async function getCurrentPushSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

export async function subscribeWebPush(): Promise<PushSubscription> {
  if (!isPushSupported()) {
    if (isIOS() && !isStandaloneMode()) {
      throw new Error('บน iOS กรุณากด "แชร์" → "เพิ่มไปยังหน้าจอโฮม" แล้วเปิดผ่านไอคอนแอปก่อนเปิดรับแจ้งเตือน');
    }
    throw new Error('เบราว์เซอร์นี้ไม่รองรับ Web Push Notification');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('ไม่ได้รับอนุญาตให้แสดงการแจ้งเตือน กรุณาเปิดสิทธิ์ Notification ในการตั้งค่าเบราว์เซอร์');
  }

  const { publicKey, enabled } = await apiRequest<{ publicKey: string; enabled: boolean }>(
    '/api/push/vapid-public-key'
  );
  if (!enabled || !publicKey) {
    throw new Error('ระบบยังไม่ได้ตั้งค่า VAPID Key สำหรับส่งการแจ้งเตือน');
  }

  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }

  const json = sub.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    throw new Error('ไม่สามารถอ่านข้อมูลคีย์ Push จากอุปกรณ์ได้');
  }

  await apiRequest('/api/push/subscribe', {
    method: 'POST',
    body: JSON.stringify({
      endpoint: json.endpoint,
      keys: {
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
      },
    }),
  });

  return sub;
}

export async function unsubscribeWebPush(): Promise<void> {
  const sub = await getCurrentPushSubscription();
  const endpoint = sub?.endpoint || '';
  if (sub) {
    await sub.unsubscribe().catch(() => {});
  }
  await apiRequest('/api/push/unsubscribe', {
    method: 'POST',
    body: JSON.stringify({ endpoint }),
  });
}
