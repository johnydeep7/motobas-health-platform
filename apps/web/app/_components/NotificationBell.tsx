'use client';

import { useCallback, useEffect, useState } from 'react';
import { arabicDigits } from '../_lib/digits';

/** One item of the clinic's in-app bell, exactly as the staff API returns it (see docs/NOTIFICATIONS.md). */
export type StaffNotification = {
  id: string;
  type: 'BOOKING_CREATED' | 'BOOKING_CANCELLED' | 'BOOKING_RESCHEDULED' | 'BOOKING_REMINDER' | 'MESSAGE_UNDELIVERED' | string;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  bookingId: string | null;
  publicReference: string | null;
  organizationId: string;
  branchId: string | null;
  data: Record<string, unknown>;
};

type Call = (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; data: Record<string, unknown> }>;

const POLL_MS = 30_000;

/** "منذ 5 دقايق" in words a receptionist reads at a glance, falling back to the date after a day. */
export function sinceLabel(iso: string, now: number = Date.now()): string {
  const diff = Math.max(0, now - new Date(iso).getTime());
  const unit = (n: number, one: string, two: string, few: string) =>
    n === 1 ? `منذ ${one}` : n === 2 ? `منذ ${two}` : `منذ ${n} ${n >= 3 && n <= 10 ? few : one}`;
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return 'الآن';
  if (minutes < 60) return unit(minutes, 'دقيقة', 'دقيقتين', 'دقايق');
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return unit(hours, 'ساعة', 'ساعتين', 'ساعات');
  const days = Math.floor(hours / 24);
  if (days < 7) return unit(days, 'يوم', 'يومين', 'أيام');
  return new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'short' }).format(new Date(iso));
}

/**
 * The staff notification bell: an unread count, the newest items, and one click to the booking an item is about.
 * It reads the same API the mobile app will use, so both show the same events.
 */
export default function NotificationBell({
  call,
  organizationId,
  onOpen,
  onUnreadChange,
}: {
  call: Call;
  organizationId?: string;
  onOpen: (item: StaffNotification) => void;
  /** The same unread count the bell draws, for a screen that shows it somewhere else too. */
  onUnreadChange?: (unread: number) => void;
}) {
  const [items, setItems] = useState<StaffNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    const query = `?limit=20${organizationId ? `&organizationId=${encodeURIComponent(organizationId)}` : ''}`;
    try {
      const r = await call(`/staff/notifications${query}`);
      if (!r.ok) {
        setFailed(true);
        return;
      }
      setFailed(false);
      setItems(Array.isArray(r.data.items) ? (r.data.items as StaffNotification[]) : []);
      setUnread(Number(r.data.unreadCount ?? 0));
      onUnreadChange?.(Number(r.data.unreadCount ?? 0));
    } catch {
      // The poll runs on a timer with nobody awaiting it, so a request that never reached the server would surface as
      // an unhandled rejection. It is the same answer as a refused one: the bell could not read, and it says so.
      setFailed(true);
    }
  }, [call, organizationId, onUnreadChange]);

  // A quiet poll keeps the count honest while the panel is open; a hidden tab does not poll.
  useEffect(() => {
    void load();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  async function openItem(item: StaffNotification) {
    setOpen(false);
    if (!item.read) {
      const r = await call(`/staff/notifications/${item.id}/read`, 'POST');
      if (r.ok) {
        setUnread(Number(r.data.unreadCount ?? 0));
        setItems((cur) => cur.map((x) => (x.id === item.id ? { ...x, read: true } : x)));
      }
    }
    onOpen(item);
  }

  async function markAll() {
    setBusy(true);
    const r = await call('/staff/notifications/read-all', 'POST', organizationId ? { organizationId } : {});
    setBusy(false);
    if (r.ok) {
      setUnread(Number(r.data.unreadCount ?? 0));
      setItems((cur) => cur.map((x) => ({ ...x, read: true })));
    }
  }

  return (
    <div className="notif">
      <button
        type="button"
        className="notif-bell"
        aria-label={unread > 0 ? `الإشعارات، ${arabicDigits(unread)} غير مقروء` : 'الإشعارات'}
        aria-expanded={open}
        onClick={() => {
          setOpen((v) => !v);
          if (!open) void load();
        }}
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M6 9a6 6 0 1 1 12 0c0 4 1.5 5.5 2 6H4c.5-.5 2-2 2-6Z" />
          <path d="M10 19a2 2 0 0 0 4 0" />
        </svg>
        {unread > 0 && (
          <span className="notif-badge" aria-hidden="true">
            {unread > 99 ? '٩٩+' : arabicDigits(unread)}
          </span>
        )}
      </button>
      {open && (
        <>
          <button type="button" className="notif-backdrop" aria-label="إغلاق الإشعارات" onClick={() => setOpen(false)} />
          <div className="notif-panel" role="dialog" aria-label="الإشعارات">
            <div className="notif-head">
              <strong>الإشعارات</strong>
              {unread > 0 && (
                <button type="button" disabled={busy} onClick={() => void markAll()}>
                  تحديد الكل كمقروء
                </button>
              )}
            </div>
            {failed && <p className="notif-empty">مقدرناش نحمّل الإشعارات. جرّب تحديث الصفحة.</p>}
            {!failed && !items.length && <p className="notif-empty">مفيش إشعارات لسه. أول ما يوصل حجز جديد هتلاقيه هنا.</p>}
            <ul className="notif-list">
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`notif-item${item.read ? '' : ' unread'}${item.type === 'MESSAGE_UNDELIVERED' ? ' warn' : ''}`}
                    onClick={() => void openItem(item)}
                  >
                    <span className="notif-item-head">
                      <strong>{item.title}</strong>
                      <time dateTime={new Date(item.createdAt).toISOString()}>{sinceLabel(item.createdAt)}</time>
                    </span>
                    <span className="notif-item-body">{item.body}</span>
                    {item.publicReference && (
                      <span className="notif-item-ref" dir="ltr">
                        {item.publicReference}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
