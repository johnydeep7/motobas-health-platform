'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { track } from '../_lib/track';
import Script from 'next/script';

/**
 * Privacy-friendly visitor counts (Umami Cloud, EU region, no cookies) on PUBLIC pages only.
 * Never loaded on booking, staff, admin, provider or clinic sign-up pages, and the filter below also drops
 * any event for those paths if the visitor navigates there client-side. Query strings are not sent.
 * The website ID is a public identifier, not a secret.
 */
const WEBSITE_ID = '51f302ea-e6e0-49fe-86e6-7c9500bf775b';
const PUBLIC = [/^\/$/, /^\/search(\/|$)/, /^\/directory(\/|$)/, /^\/trust(\/|$)/, /^\/privacy(\/|$)/, /^\/terms(\/|$)/];
const FILTER =
  "window.motobasUmamiFilter=function(type,payload){var p;try{p=new URL(String((payload&&payload.url)||location.href),location.href).pathname;}catch(e){return false;}return (p==='/'||/^\\/(search|directory|trust)(\\/|$)/.test(p))?payload:false;};";
export const isPublicPath = (p: string) => PUBLIC.some((r) => r.test(p));

export default function PublicAnalytics() {
  const path = usePathname() ?? '';
  useEffect(() => {
    if (isPublicPath(path)) track({ type: 'PAGE_VIEW' });
  }, [path]);
  if (!isPublicPath(path)) return null;
  return (
    <>
      <Script id="umami-filter" strategy="afterInteractive">
        {FILTER}
      </Script>
      <Script
        src="https://cloud.umami.is/script.js"
        strategy="afterInteractive"
        data-website-id={WEBSITE_ID}
        data-exclude-search="true"
        data-do-not-track="true"
        data-before-send="motobasUmamiFilter"
      />
    </>
  );
}
