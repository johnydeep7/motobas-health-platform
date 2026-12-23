'use client';

import { channelHref, type ContactChannel } from '../_lib/site-contact';

/**
 * «تواصل» in the header: the ways to reach him, one tap away.
 *
 * A menu rather than a page, because the visitor who wants to ask something should not lose the page they were reading.
 * It is a <details>, so it opens without JavaScript, closes on a second tap, and is reachable from the keyboard the way
 * the browser already does it. The channels are his: WhatsApp, Telegram, a phone number, an address or a link, in the
 * order he put them, and a channel he switched off is not here at all.
 */
export default function ContactMenu({ label, channels }: { label: string; channels: ContactChannel[] }) {
  const shown = channels.filter((channel) => channel.enabled && channelHref(channel).href);
  return (
    <details className="nav-contact">
      <summary>{label}</summary>
      <div className="nav-contact-menu" aria-label={label}>
        <a className="nav-contact-page" href="/contact">
          صفحة التواصل والرسائل
        </a>
        {shown.map((channel) => {
          const { href, ltr, external } = channelHref(channel);
          return (
            <a
              key={channel.id}
              href={href}
              dir={ltr ? 'ltr' : undefined}
              target={external ? '_blank' : undefined}
              rel={external ? 'noopener noreferrer' : undefined}
            >
              {channel.label}
            </a>
          );
        })}
      </div>
    </details>
  );
}
