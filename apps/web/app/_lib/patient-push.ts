'use client';

import { apiBase } from './api-base';

/**
 * Free reminders on the patient's own browser.
 *
 * No account, no SMS, no message credit: the browser subscribes to the push service it already has, and the API signs
 * each reminder with its own key pair. Everything here degrades quietly — a browser without push support, a server
 * with no key pair configured, or a patient who says no simply means the offer is not shown.
 */
export type ReminderStatus = 'unsupported' | 'unavailable' | 'off' | 'denied' | 'on' | 'error';

const CONFIG = '/public/patient-reminders/config';
const SUBSCRIBE = '/public/patient-reminders/subscribe';
const UNSUBSCRIBE = '/public/patient-reminders/unsubscribe';

export function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/** A VAPID key arrives base64url; the browser wants the bytes. */
export function keyBytes(base64: string): Uint8Array {
  const padded = base64
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
  const raw = atob(padded);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export async function serverConfig(): Promise<{ enabled: boolean; publicKey: string | null }> {
  try {
    const res = await fetch(`${apiBase}${CONFIG}`, { cache: 'no-store' });
    if (!res.ok) return { enabled: false, publicKey: null };
    const data = (await res.json()) as { enabled?: boolean; publicKey?: string | null };
    return { enabled: data.enabled === true && !!data.publicKey, publicKey: data.publicKey ?? null };
  } catch {
    return { enabled: false, publicKey: null };
  }
}

export async function activeRegistration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration();
  if (!existing) await navigator.serviceWorker.register('/sw.js');
  return navigator.serviceWorker.ready;
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await activeRegistration();
  return registration.pushManager.getSubscription();
}

async function post(path: string, body: unknown): Promise<boolean> {
  try {
    const res = await fetch(`${apiBase}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** What the page should show: nothing at all unless this browser can and may take reminders. */
export async function reminderStatus(reference: string, token: string): Promise<ReminderStatus> {
  if (!pushSupported()) return 'unsupported';
  if (!reference || !token) return 'unavailable';
  const cfg = await serverConfig();
  if (!cfg.enabled) return 'unavailable';
  if (Notification.permission === 'denied') return 'denied';
  try {
    return (await currentSubscription()) ? 'on' : 'off';
  } catch {
    return 'off';
  }
}

/** Asks the browser for permission and registers this device with the API for one booking. */
export async function enableReminders(reference: string, token: string): Promise<ReminderStatus> {
  if (!pushSupported()) return 'unsupported';
  const cfg = await serverConfig();
  if (!cfg.enabled || !cfg.publicKey) return 'unavailable';
  let permission: NotificationPermission;
  try {
    permission = await Notification.requestPermission();
  } catch {
    return 'error';
  }
  if (permission === 'denied') return 'denied';
  if (permission !== 'granted') return 'off';
  try {
    const registration = await activeRegistration();
    const existing = await registration.pushManager.getSubscription();
    const subscription =
      existing ??
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(cfg.publicKey) as unknown as BufferSource,
      }));
    const json = subscription.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return 'error';
    const ok = await post(SUBSCRIBE, {
      publicReference: reference,
      manageToken: token,
      subscription: { endpoint: json.endpoint, keys: json.keys },
    });
    return ok ? 'on' : 'error';
  } catch {
    return 'error';
  }
}

/** Turns the reminder off on this device, and tells the server to forget the subscription. */
export async function disableReminders(reference: string, token: string): Promise<ReminderStatus> {
  if (!pushSupported()) return 'unsupported';
  try {
    const subscription = await currentSubscription();
    if (!subscription) return 'off';
    const json = subscription.toJSON() as { endpoint?: string };
    if (json.endpoint) await post(UNSUBSCRIBE, { publicReference: reference, manageToken: token, endpoint: json.endpoint });
    await subscription.unsubscribe();
    return 'off';
  } catch {
    return 'error';
  }
}
