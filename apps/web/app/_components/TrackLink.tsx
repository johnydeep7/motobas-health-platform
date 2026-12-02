'use client';

import type { ReactNode } from 'react';
import { track } from '../_lib/track';

type Event = { type: 'PAGE_VIEW' | 'PROVIDER_VIEW' | 'CONTACT_TAP'; contactKind?: 'CALL' | 'WHATSAPP' | 'DIRECTIONS'; organizationId?: string; directoryListingId?: string };

/** A plain link that also records a privacy-safe contact tap (no patient data, just the counter). */
export default function TrackLink({ href, event, children, rel, target }: { href: string; event: Event; children: ReactNode; rel?: string; target?: string }) {
  return <a href={href} rel={rel} target={target} onClick={() => track(event)}>{children}</a>;
}
