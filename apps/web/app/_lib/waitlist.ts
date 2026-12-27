'use client';

import { apiBase } from './api-base';
import { activeRegistration, keyBytes, pushSupported, serverConfig } from './patient-push';
import type { ReminderStatus } from './patient-push';

/**
 * «قايمة الانتظار»: the patient's own link, and the free browser notification that tells them a time opened.
 *
 * No account, no SMS and no message credit: the same Web Push channel the appointment reminders ride, pointed at the
 * waiting list. The link (entry + secret) is what proves it is their place in the line, so it is kept on this device the
 * way a booking's own pair is, and a browser that says no simply means the offer waits for them on their page.
 */
export type WaitlistLink = { entryId: string; token: string };

const KEY = 'motobas.waitlist';

export function rememberWaitlistLink(link: WaitlistLink): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(link));
  } catch {
    // A browser with storage blocked still works for this visit; only the «come back later» shortcut is lost.
  }
}

export function savedWaitlistLink(): WaitlistLink | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WaitlistLink>;
    return parsed.entryId && parsed.token ? { entryId: parsed.entryId, token: parsed.token } : null;
  } catch {
    return null;
  }
}

export function forgetWaitlistLink(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // Nothing to do: there is nothing stored to forget.
  }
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

/** What the form should offer: nothing at all unless this browser can and may take notifications. */
export async function waitlistPushStatus(link: WaitlistLink): Promise<ReminderStatus> {
  if (!pushSupported()) return 'unsupported';
  if (!link.entryId || !link.token) return 'unavailable';
  const cfg = await serverConfig();
  if (!cfg.enabled) return 'unavailable';
  if (Notification.permission === 'denied') return 'denied';
  try {
    const registration = await activeRegistration();
    return (await registration.pushManager.getSubscription()) ? 'on' : 'off';
  } catch {
    return 'off';
  }
}

/** Asks the browser for permission and registers this device for this entry in the line. */
export async function enableWaitlistPush(link: WaitlistLink): Promise<ReminderStatus> {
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
    const ok = await post('/public/waitlist/reminders/subscribe', {
      entryId: link.entryId,
      token: link.token,
      subscription: { endpoint: json.endpoint, keys: json.keys },
    });
    return ok ? 'on' : 'error';
  } catch {
    return 'error';
  }
}

/** Turns it off on this device, and tells the server to forget the subscription. */
export async function disableWaitlistPush(link: WaitlistLink): Promise<ReminderStatus> {
  if (!pushSupported()) return 'unsupported';
  try {
    const registration = await activeRegistration();
    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return 'off';
    const json = subscription.toJSON() as { endpoint?: string };
    if (json.endpoint)
      await post('/public/waitlist/reminders/unsubscribe', { entryId: link.entryId, token: link.token, endpoint: json.endpoint });
    await subscription.unsubscribe();
    return 'off';
  } catch {
    return 'error';
  }
}

/** The page a patient keeps: their place in the line, and any time on offer right now. */
export type WaitlistStatusView = {
  id: string;
  status: string;
  dayKey: string;
  clinic: string;
  branch: string;
  service: string;
  position: number | null;
  offer: { id: string; expiresAt: string; startsAt: string; endsAt: string; token: string } | null;
};
