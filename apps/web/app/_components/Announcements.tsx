'use client';

import { useEffect, useState } from 'react';
import { Announcement, dismissedAnnouncementIds, fetchLiveAnnouncements, rememberAnnouncementDismissed } from '../_lib/announcements';
import { track } from '../_lib/track';
import { INSTALL_PROMPT_EVENT, isInstallOfferVisible } from '../_lib/prompts';

/**
 * What the owner published for the website as a bar above the page or a modal that opens with it.
 *
 * Nothing here is server-rendered and nothing is fetched before the page paints: the first HTML the visitor receives is
 * exactly the page, and this component asks for the live announcements only after it has mounted. A visitor who closed
 * one keeps it closed on this device, so a modal asks once and not on every page.
 *
 * AFTER_BOOKING announcements are not shown here: they belong to the moment after a real booking, and InstallPrompt
 * owns that moment.
 */
const PUBLIC_ONLY = ['/admin', '/staff'];

/**
 * A strip over the content is friction in the middle of a task, so the booking form does not get one.
 *
 * Measured on 2026-12-28 at 412x915, on /book as a first-time visitor opens it: the app-install bar above the page pushed
 * the day picker down to 845-897, while the sticky «أرسل طلب الحجز» bar starts at 827. The chips sat behind the submit
 * button, and a tap on a day hit the button instead of the day. With the bar gone the same chips sit at 782-834, clear of
 * it. The flow is two screens: the visitor meets the bar again on the page they came from.
 */
const NO_BAR = ['/book'];

export default function Announcements() {
  const [items, setItems] = useState<Announcement[]>([]);
  const [closed, setClosed] = useState<string[]>([]);
  const [installOfferVisible, setInstallOfferVisible] = useState(() => isInstallOfferVisible());

  useEffect(() => {
    const onInstall = (event: Event) => {
      const detail = (event as CustomEvent<{ visible?: boolean }>).detail;
      setInstallOfferVisible(detail?.visible === true);
    };
    setInstallOfferVisible(isInstallOfferVisible());
    window.addEventListener(INSTALL_PROMPT_EVENT, onInstall);
    return () => window.removeEventListener(INSTALL_PROMPT_EVENT, onInstall);
  }, []);

  useEffect(() => {
    // The owner's own panel and the staff pages are not the audience for a public announcement, and a page in the
    // middle of a task keeps its screen to itself.
    const here = window.location.pathname;
    const under = (base: string) => here === base || here.startsWith(`${base}/`);
    if (PUBLIC_ONLY.some(under) || NO_BAR.some(under)) return;
    let live = true;
    const gone = dismissedAnnouncementIds();
    void fetchLiveAnnouncements('web').then((list) => {
      if (!live) return;
      const shown = list.filter((a) => a.trigger === 'PAGE_LOAD' && !gone.includes(a.id));
      setItems(shown);
      // One count per announcement per page load, which is what "how many saw it" means here.
      for (const announcement of shown) track({ type: 'ANNOUNCEMENT_VIEW', detail: announcement.id });
    });
    return () => {
      live = false;
    };
  }, []);

  const close = (announcement: Announcement) => {
    // Dismissible means "do not ask me again on this device". A non-dismissible one closes for this page view only, so
    // it never traps the visitor, but it is back on the next page they open.
    if (announcement.dismissible) {
      rememberAnnouncementDismissed(announcement.id);
      track({ type: 'ANNOUNCEMENT_DISMISS', detail: announcement.id });
    }
    setClosed((prev) => [...prev, announcement.id]);
  };

  // One prompt at a time: the install offer has the button, so the announcement waits while it is on screen.
  const visible = installOfferVisible ? [] : items.filter((a) => !closed.includes(a.id));
  const bar = visible.find((a) => a.style === 'BAR');
  const modal = visible.find((a) => a.style === 'MODAL');
  if (!bar && !modal) return null;

  return (
    <>
      {bar && (
        <div className="announcement-bar" role="status">
          <span className="announcement-text">{bar.text}</span>
          {bar.button && (
            <a
              className="announcement-action"
              href={bar.button.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => track({ type: 'ANNOUNCEMENT_CLICK', detail: bar.id })}
            >
              {bar.button.label}
            </a>
          )}
          {bar.dismissible && (
            <button type="button" className="announcement-close" aria-label="إغلاق الإعلان" onClick={() => close(bar)}>
              ×
            </button>
          )}
        </div>
      )}
      {modal && (
        <div className="announcement-backdrop" role="dialog" aria-modal="true" aria-labelledby={`announcement-${modal.id}`}>
          <div className="announcement-modal">
            <p id={`announcement-${modal.id}`} className="announcement-text">
              {modal.text}
            </p>
            {modal.button && (
              <a
                className="announcement-action"
                href={modal.button.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => track({ type: 'ANNOUNCEMENT_CLICK', detail: modal.id })}
              >
                {modal.button.label}
              </a>
            )}
            <button type="button" className="announcement-close" onClick={() => close(modal)}>
              {modal.dismissible ? 'إغلاق' : 'حسناً'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
