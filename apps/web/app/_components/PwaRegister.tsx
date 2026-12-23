'use client';

import { useEffect } from 'react';

/**
 * Registers the service worker, after the page has loaded and never before.
 *
 * It is what makes the site installable to the home screen, which is how a patient gets an app icon without a store.
 * Registration is best effort: a browser that refuses (an old one, a page served over plain HTTP, private mode) simply
 * runs the site as a normal website, and nothing on the page depends on this succeeding.
 */
export default function PwaRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    if (window.location.protocol !== 'https:' && window.location.hostname !== 'localhost') return;
    const register = () => {
      void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    };
    if (document.readyState === 'complete') {
      register();
      return;
    }
    window.addEventListener('load', register, { once: true });
    return () => window.removeEventListener('load', register);
  }, []);
  return null;
}
