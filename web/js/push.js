// Turning reminders on and off for this device (browser push).
//
// Browser rules we follow:
//   - Ask for permission only from a tap (never on page load).
//   - On iPhone, push works only when Daymate is opened from the Home Screen.
//   - Keep the subscription on the server, keyed to this family member.

import { store } from './store.js';

const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

/** 'ok' | 'denied' | 'ios-needs-install' | 'unsupported' | 'local' | 'server-off' */
export function pushState() {
  if (store.mode !== 'server') return 'local';
  if (!store.pushAvailable) return 'server-off';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return isIOS() && !isStandalone() ? 'ios-needs-install' : 'unsupported';
  }
  if (Notification.permission === 'denied') return 'denied';
  return 'ok';
}

async function registration() {
  const reg = await navigator.serviceWorker.getRegistration('./');
  return reg || navigator.serviceWorker.register('./sw.js');
}

export async function isSubscribed() {
  if (pushState() !== 'ok') return false;
  try {
    const reg = await registration();
    return Boolean(await reg.pushManager.getSubscription());
  } catch {
    return false;
  }
}

function toUint8(base64url) {
  const padding = '='.repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** Must be called from a tap. Returns true when reminders are on. */
export async function enablePush() {
  if (pushState() !== 'ok') return false;
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return false;
  const { publicKey } = await store.repo.pushKey();
  if (!publicKey) return false;
  const reg = await registration();
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toUint8(publicKey) });
  }
  await store.repo.pushSubscribe(sub.toJSON());
  return true;
}

export async function disablePush() {
  try {
    const reg = await registration();
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await store.repo.pushUnsubscribe(sub.endpoint);
      await sub.unsubscribe();
    }
  } catch {
    // Nothing to turn off.
  }
}
