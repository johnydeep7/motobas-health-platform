'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import {
  Announcement,
  dismissedAnnouncementIds,
  fetchLiveAnnouncements,
  hasBookedOnThisDevice,
  isPhone,
  rememberAnnouncementDismissed,
} from '../_lib/announcements';
import { track } from '../_lib/track';
import { setInstallOfferVisible } from '../_lib/prompts';

/**
 * The "install the app" offer, shown only when it can actually mean something.
 *
 * It waits for three things and then appears once: the visitor is on a phone, they have really booked on this device,
 * and they have not closed it before. A desktop visitor never sees it, and a first-time visitor never sees it before
 * they have done anything. The words are the owner's: a live announcement with the AFTER_BOOKING trigger replaces the
 * default sentence, and its optional button is his (the APK, a page, anything). The install button itself is the
 * browser's own install prompt, so nothing is downloaded from a store and nothing costs anything.
 *
 * The site is a PWA: on Android it installs from Chrome's own prompt, on iPhone from Safari's Share menu. That is what
 * makes this free where a Play account is not.
 */
const SEEN = 'motobas.install-prompt-seen.v1';
const DEFAULT_KEY = 'pwa-install';
/** The booking page fires this the moment a booking really went through, so the offer can appear without a reload. */
export const BOOKED_EVENT = 'motobas:booked';
/** Two prompts must never stack: see _lib/prompts. This offer carries the install button, so the bar steps aside. */
export { INSTALL_PROMPT_EVENT } from '../_lib/prompts';

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice?: Promise<{ outcome: 'accepted' | 'dismissed' }> };

const isStandalone = () => {
  try {
    return (
      window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
    );
  } catch {
    return false;
  }
};
const isIos = () => /iPhone|iPad|iPod/i.test(navigator.userAgent);

export default function InstallPrompt() {
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  // A strip pinned over the content is friction in the middle of a task: it belongs on the two pages where someone is
  // browsing (home and a place page), not on the booking flow or the page that follows it.
  const pathname = usePathname();
  const onPromoPage = pathname === '/' || pathname.startsWith('/directory/place/');
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);
  const [shown, setShown] = useState(false);
  const [hint, setHint] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      track({ type: 'APP_INSTALLED', detail: DEFAULT_KEY });
      setShown(false);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const check = useCallback(async () => {
    if (!isPhone() || isStandalone() || !hasBookedOnThisDevice()) return;
    const gone = dismissedAnnouncementIds();
    const list = await fetchLiveAnnouncements('web');
    const offer = list.find((a) => a.trigger === 'AFTER_BOOKING' && !gone.includes(a.id)) ?? null;
    const key = offer?.id ?? DEFAULT_KEY;
    if (gone.includes(key)) return;
    // Once per visit, so a patient browsing after booking is not asked on every page. Closing it is permanent.
    try {
      if (sessionStorage.getItem(SEEN) === key) return;
      sessionStorage.setItem(SEEN, key);
    } catch {
      /* ignore */
    }
    setAnnouncement(offer);
    setShown(true);
    // "Saw it" only counts for an announcement the owner wrote; the built-in fallback is not his wording.
    if (offer) track({ type: 'ANNOUNCEMENT_VIEW', detail: offer.id });
  }, []);

  // The banner is pinned to the bottom of the viewport, so the page keeps a matching strip of space while it is on
  // screen. Without it the banner sits on top of a live control at the bottom of a card, which is how it covered
  // «شارك على واتساب» on the place page.
  useEffect(() => {
    const on = shown && !dismissed && onPromoPage;
    document.body.classList.toggle('has-install-prompt', on);
    return () => document.body.classList.remove('has-install-prompt');
  }, [shown, dismissed, onPromoPage]);

  // Tell the announcement bar whether this offer is on screen, so a phone never shows two install prompts at once.
  useEffect(() => {
    setInstallOfferVisible(shown && !dismissed);
  }, [shown, dismissed]);
  useEffect(() => () => setInstallOfferVisible(false), []);

  useEffect(() => {
    void check();
    const onBooked = () => void check();
    window.addEventListener(BOOKED_EVENT, onBooked);
    return () => window.removeEventListener(BOOKED_EVENT, onBooked);
  }, [check]);

  if (!shown || dismissed || !onPromoPage) return null;

  const key = announcement?.id ?? DEFAULT_KEY;
  const close = () => {
    rememberAnnouncementDismissed(key);
    if (announcement) track({ type: 'ANNOUNCEMENT_DISMISS', detail: key });
    setDismissed(true);
  };

  const install = async () => {
    track({ type: 'INSTALL_TAP', detail: key });
    if (installEvent) {
      await installEvent.prompt().catch(() => undefined);
      const choice = await installEvent.userChoice?.catch(() => undefined);
      if (choice?.outcome === 'dismissed') setInstallEvent(null);
      return;
    }
    // No browser prompt (iPhone, or Chrome that already declined once): say where the button is instead.
    setHint(true);
  };

  return (
    <div className="install-prompt" role="region" aria-label="تثبيت التطبيق">
      <span className="announcement-text">{announcement?.text ?? 'ثبّت ميعاد على شاشتك الرئيسية، وافتحه كأي تطبيق دون تنزيل شيء.'}</span>
      <span className="install-actions">
        <button type="button" className="announcement-action" onClick={() => void install()}>
          ثبّت التطبيق
        </button>
        {announcement?.button && (
          <a
            className="announcement-link"
            href={announcement.button.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => track({ type: 'ANNOUNCEMENT_CLICK', detail: key })}
          >
            {announcement.button.label}
          </a>
        )}
        <button type="button" className="announcement-close" aria-label="إغلاق" onClick={close}>
          ×
        </button>
      </span>
      {hint && (
        <span className="install-hint">
          {isIos()
            ? 'من سفاري: زر المشاركة، ثم «إضافة إلى الشاشة الرئيسية».'
            : 'من قائمة المتصفح اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».'}
        </span>
      )}
    </div>
  );
}
