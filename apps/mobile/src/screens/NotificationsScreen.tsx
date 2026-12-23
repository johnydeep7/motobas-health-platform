import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { staffNotificationRead, staffNotifications, staffNotificationsReadAll, StaffNotification } from '../api';
import { BackLink, Btn, Notice, T, arNum, colors, shape, space, type } from '../ui';

/** How often the open list asks again while the person is looking at it, matching the web panel. */
const POLL_MS = 30_000;

/**
 * "منذ 5 دقايق" in words a receptionist reads at a glance, falling back to the date after a week. The same wording
 * the web bell uses, so the two surfaces read the same.
 */
export function sinceLabel(iso: string, now: number = Date.now()): string {
  const diff = Math.max(0, now - new Date(iso).getTime());
  const unit = (n: number, one: string, two: string, few: string) =>
    n === 1 ? `منذ ${one}` : n === 2 ? `منذ ${two}` : `منذ ${arNum(n)} ${n >= 3 && n <= 10 ? few : one}`;
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return 'الآن';
  if (minutes < 60) return unit(minutes, 'دقيقة', 'دقيقتين', 'دقايق');
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return unit(hours, 'ساعة', 'ساعتين', 'ساعات');
  const days = Math.floor(hours / 24);
  if (days < 7) return unit(days, 'يوم', 'يومين', 'أيام');
  return new Date(iso).toLocaleDateString('ar-EG', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short' });
}

/**
 * The clinic's notification bell, the same inbox the web staff panel shows (docs/NOTIFICATIONS.md): what arrived, how
 * long ago, one tap to mark an item read and open the booking it is about, and one button to clear the badge.
 *
 * No organization is passed, so the list covers every clinic and branch the signed-in member belongs to; the app has no
 * clinic scope selector, and a person who runs two branches still wants to know what happened in both.
 */
export default function NotificationsScreen({
  onBack,
  onOpen,
  onUnread,
}: {
  onBack: () => void;
  onOpen: (item: StaffNotification) => void;
  onUnread: (unread: number) => void;
}) {
  const [items, setItems] = useState<StaffNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [older, setOlder] = useState(false);
  const [failed, setFailed] = useState(false);
  const [msg, setMsg] = useState('');

  const load = useCallback(
    async (before?: string) => {
      if (before) setOlder(true);
      else setBusy(true);
      const r = await staffNotifications(undefined, { limit: 30, before });
      if (before) setOlder(false);
      else {
        setBusy(false);
        setLoaded(true);
      }
      if (!r.ok) {
        setFailed(true);
        return;
      }
      setFailed(false);
      const page = r.data;
      const fresh = Array.isArray(page.items) ? page.items : [];
      setItems((cur) => (before ? [...cur, ...fresh] : fresh));
      setNextBefore(page.nextBefore ?? null);
      setUnread(Number(page.unreadCount ?? 0));
      onUnread(Number(page.unreadCount ?? 0));
    },
    [onUnread],
  );

  useEffect(() => {
    void load();
  }, [load]);
  // A quiet poll keeps the list current while it is open, the way the web panel does.
  useEffect(() => {
    const t = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(t);
  }, [load]);

  async function openItem(item: StaffNotification) {
    if (!item.read) {
      const r = await staffNotificationRead(item.id);
      if (r.ok) {
        const n = Number(r.data.unreadCount ?? Math.max(0, unread - 1));
        setUnread(n);
        onUnread(n);
        setItems((cur) => cur.map((x) => (x.id === item.id ? { ...x, read: true } : x)));
      }
    }
    onOpen(item);
  }

  async function markAll() {
    setMsg('');
    const r = await staffNotificationsReadAll();
    if (!r.ok) {
      setMsg('مقدرناش نحدّد الكل كمقروء. جرّب تاني.');
      return;
    }
    const n = Number(r.data.unreadCount ?? 0);
    setUnread(n);
    onUnread(n);
    setItems((cur) => cur.map((x) => ({ ...x, read: true })));
  }

  return (
    <FlatList
      data={items}
      keyExtractor={(x) => x.id}
      contentContainerStyle={{ padding: 16, gap: space.md }}
      refreshControl={<RefreshControl refreshing={busy} onRefresh={() => void load()} tintColor={colors.brand} />}
      ListHeaderComponent={
        <View style={{ gap: space.md }}>
          {/* Cairo's descender hangs below the 38px line box at this size, so the row keeps room under it: without that
          the next rule sits a few pixels under the ink and the word reads as cut. */}
          <View
            style={{ flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingBottom: space.sm }}
          >
            <T bold size={type.display}>
              الإشعارات
            </T>
            <BackLink onPress={onBack} />
          </View>
          {unread > 0 ? <Btn label={`تحديد الكل كمقروء (${arNum(unread)})`} kind="ghost" onPress={() => void markAll()} /> : null}
          {failed ? <Notice text="مقدرناش نحمّل الإشعارات. اسحب لأسفل للمحاولة تاني." /> : null}
          <Notice text={msg} />
        </View>
      }
      ListEmptyComponent={
        !loaded || busy ? <T muted>لحظة...</T> : failed ? undefined : <Notice text="مفيش إشعارات لسه. أول ما يوصل حجز جديد هتلاقيه هنا." />
      }
      ListFooterComponent={
        nextBefore ? (
          <View style={{ paddingTop: 4 }}>
            <Btn label={older ? 'لحظة...' : 'الأقدم'} kind="ghost" busy={older} onPress={() => void load(nextBefore)} />
          </View>
        ) : (
          <View style={{ height: 8 }} />
        )
      }
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${item.title}${item.read ? '' : '، غير مقروء'}`}
          onPress={() => void openItem(item)}
          style={({ pressed }) => [
            s.item,
            !item.read && s.unread,
            item.type === 'MESSAGE_UNDELIVERED' && s.warn,
            pressed && { opacity: 0.85 },
          ]}
        >
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}>
            {item.read ? null : <View style={{ width: 8, height: 8, borderRadius: shape.rBadge, backgroundColor: colors.brand }} />}
            <T bold style={{ flex: 1 }}>
              {item.title}
            </T>
            <T muted size={type.micro}>
              {sinceLabel(item.createdAt)}
            </T>
          </View>
          {/* The reference is on the action line below, so the body drops it rather than printing it twice. */}
          <T muted size={type.small}>
            {item.body
              .split(' · ')
              .filter((part) => part.trim() !== (item.publicReference ?? ''))
              .join(' · ')}
          </T>
          <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: 8 }}>
            {item.publicReference ? (
              <T size={type.micro} style={{ writingDirection: 'ltr' }} muted>
                {item.publicReference}
              </T>
            ) : null}
            {item.bookingId ? (
              <T size={type.micro} muted>
                افتح الحجز ›
              </T>
            ) : null}
          </View>
        </Pressable>
      )}
    />
  );
}

const s = StyleSheet.create({
  item: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: shape.rCard,
    padding: space.md,
    gap: space.sm,
  },
  unread: { borderColor: colors.brand, backgroundColor: colors.soft },
  warn: { borderColor: colors.accent },
});
