import { useCallback, useEffect, useState } from 'react';
import { Linking, Modal, Pressable, View } from 'react-native';
import type { ViewStyle } from 'react-native';
import { Announcement, listAnnouncements, trackEvent } from './api';
import { dismissAnnouncement, loadDismissedAnnouncements } from './storage';
import { Btn, Card, colors, T } from './ui';

/**
 * The owner's announcements inside the app, read from the same endpoint the site reads.
 *
 * A PAGE_LOAD announcement shows on open: a bar under the title, or a modal over the app. An AFTER_BOOKING one waits
 * for the booking confirmation screen, which is the only place it makes sense ("install the app on your other phone",
 * "follow us on..."), and it is offered there once.
 *
 * The words are his. Nothing here is pushed, scheduled or fetched before the first screen has drawn, and a phone with
 * no connection simply shows no announcement.
 */
const MAX_SHOWN = 5;

const isAnnouncement = (value: unknown): value is Announcement => {
  const a = value as Partial<Announcement> | null;
  return Boolean(
    a &&
    typeof a.id === 'string' &&
    typeof a.text === 'string' &&
    a.text.trim().length &&
    (a.style === 'BAR' || a.style === 'MODAL') &&
    (a.trigger === 'PAGE_LOAD' || a.trigger === 'AFTER_BOOKING') &&
    typeof a.dismissible === 'boolean',
  );
};

async function loadLive(trigger: Announcement['trigger']): Promise<Announcement[]> {
  const result = await listAnnouncements();
  if (!result.ok || !Array.isArray(result.data)) return [];
  const dismissed = await loadDismissedAnnouncements();
  return result.data
    .filter(isAnnouncement)
    .filter((a) => a.trigger === trigger && !dismissed.includes(a.id))
    .slice(0, MAX_SHOWN);
}

export default function Announcements() {
  const [items, setItems] = useState<Announcement[]>([]);
  const [closed, setClosed] = useState<string[]>([]);

  useEffect(() => {
    let live = true;
    void loadLive('PAGE_LOAD').then((list) => {
      if (!live) return;
      setItems(list);
      for (const a of list) void trackEvent({ type: 'ANNOUNCEMENT_VIEW', detail: a.id });
    });
    return () => {
      live = false;
    };
  }, []);

  const close = useCallback((announcement: Announcement) => {
    // A dismissible announcement stays closed on this phone; a non-dismissible one closes for now and comes back next
    // time, so it can never trap the person on a screen.
    if (announcement.dismissible) {
      void dismissAnnouncement(announcement.id);
      void trackEvent({ type: 'ANNOUNCEMENT_DISMISS', detail: announcement.id });
    }
    setClosed((prev) => [...prev, announcement.id]);
  }, []);

  const visible = items.filter((a) => !closed.includes(a.id));
  const bar = visible.find((a) => a.style === 'BAR');
  const modal = visible.find((a) => a.style === 'MODAL');
  if (!bar && !modal) return null;

  return (
    <>
      {bar && (
        <View style={styles.bar} accessibilityRole="alert">
          <T style={{ color: colors.white, flexShrink: 1 }}>{bar.text}</T>
          <View style={styles.barActions}>
            {bar.button ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  void trackEvent({ type: 'ANNOUNCEMENT_CLICK', detail: bar.id });
                  void Linking.openURL(bar.button!.url);
                }}
              >
                <View style={styles.barBtn}>
                  <T bold style={{ color: colors.brandDark }}>
                    {bar.button.label}
                  </T>
                </View>
              </Pressable>
            ) : null}
            {bar.dismissible ? (
              <Pressable accessibilityRole="button" accessibilityLabel="إغلاق الإعلان" onPress={() => close(bar)} hitSlop={8}>
                <T size={22} style={{ color: colors.white, paddingHorizontal: 8 }}>
                  ×
                </T>
              </Pressable>
            ) : null}
          </View>
        </View>
      )}
      <Modal visible={!!modal} transparent animationType="fade" onRequestClose={() => modal && close(modal)}>
        <View style={styles.backdrop}>
          {modal && (
            <View style={styles.modal}>
              <T size={17}>{modal.text}</T>
              {modal.button ? (
                <Btn
                  label={modal.button.label}
                  onPress={() => {
                    void trackEvent({ type: 'ANNOUNCEMENT_CLICK', detail: modal.id });
                    void Linking.openURL(modal.button!.url);
                  }}
                />
              ) : null}
              <Btn label={modal.dismissible ? 'إغلاق' : 'حسناً'} kind="ghost" onPress={() => close(modal)} />
            </View>
          )}
        </View>
      </Modal>
    </>
  );
}

/**
 * The announcements that wait for a real booking. Rendered on the confirmation screen, where the person has just done
 * something and the message is welcome instead of intrusive.
 */
export function AfterBookingOffers() {
  const [items, setItems] = useState<Announcement[]>([]);
  const [closed, setClosed] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    void loadLive('AFTER_BOOKING').then((list) => {
      if (!live) return;
      setItems(list);
      for (const a of list) void trackEvent({ type: 'ANNOUNCEMENT_VIEW', detail: a.id });
    });
    return () => {
      live = false;
    };
  }, []);
  const visible = items.filter((a) => !closed.includes(a.id));
  if (!visible.length) return null;
  return (
    <>
      {visible.map((a) => (
        <Card key={a.id}>
          <T>{a.text}</T>
          {a.button ? (
            <Btn
              label={a.button.label}
              onPress={() => {
                void trackEvent({ type: 'ANNOUNCEMENT_CLICK', detail: a.id });
                void Linking.openURL(a.button!.url);
              }}
            />
          ) : null}
          <Btn
            label={a.dismissible ? 'إغلاق' : 'حسناً'}
            kind="ghost"
            onPress={() => {
              if (a.dismissible) {
                void dismissAnnouncement(a.id);
                void trackEvent({ type: 'ANNOUNCEMENT_DISMISS', detail: a.id });
              }
              setClosed((prev) => [...prev, a.id]);
            }}
          />
        </Card>
      ))}
    </>
  );
}

/** Typed as view styles so a plain object cannot widen "center" to string and fail the mobile typecheck. */
const styles: Record<string, ViewStyle> = {
  bar: {
    flexDirection: 'row-reverse' as const,
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: colors.brand,
  },
  barActions: { flexDirection: 'row-reverse' as const, alignItems: 'center', gap: 6, flexShrink: 0 },
  barBtn: { backgroundColor: colors.white, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  backdrop: { flex: 1, backgroundColor: '#0b2a3080', justifyContent: 'center' as const, padding: 20 },
  modal: { backgroundColor: colors.white, borderRadius: 16, padding: 20, gap: 12 },
};
