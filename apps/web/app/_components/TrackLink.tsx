'use client';

import type { ReactNode } from 'react';
import { track, type Payload } from '../_lib/track';

/** A plain link that also records a privacy-safe contact tap (no patient data, just the counter). */
export default function TrackLink({
  href,
  event,
  children,
  rel,
  target,
  className,
}: {
  href: string;
  event: Payload;
  children: ReactNode;
  rel?: string;
  target?: string;
  className?: string;
}) {
  return (
    <a href={href} rel={rel} target={target} className={className} onClick={() => track(event)}>
      {children}
    </a>
  );
}
