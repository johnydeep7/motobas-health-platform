'use client';

import { useEffect, useRef } from 'react';
import { TURNSTILE_SITE_KEY, loadTurnstile } from '../_lib/turnstile';
import type { TurnstileApi } from '../_lib/turnstile';

/**
 * The Turnstile widget itself.
 *
 * It renders only when a site key is configured, it appears only if Cloudflare decides this visitor needs to do
 * something, and it reports the token up to the form. Every failure path ends with an empty token, which the API
 * treats as "no second opinion" rather than as a reason to refuse the booking.
 */
export default function TurnstileGate({ onToken, resetSignal = 0 }: { onToken: (token: string) => void; resetSignal?: number }) {
  const holder = useRef<HTMLDivElement | null>(null);
  const widget = useRef<string | undefined>(undefined);
  const api = useRef<TurnstileApi | null>(null);
  const tokenSink = useRef(onToken);
  tokenSink.current = onToken;

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY || !holder.current) return;
    let cancelled = false;
    void loadTurnstile().then((loaded) => {
      if (cancelled || !loaded || !holder.current) return;
      api.current = loaded;
      widget.current = loaded.render(holder.current, {
        sitekey: TURNSTILE_SITE_KEY,
        appearance: 'interaction-only',
        size: 'flexible',
        theme: 'light',
        language: 'ar',
        callback: (token: string) => tokenSink.current(token),
        'expired-callback': () => tokenSink.current(''),
        'timeout-callback': () => tokenSink.current(''),
        'error-callback': () => tokenSink.current(''),
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // A token is single use. After an attempt the form asks for a fresh one, so the next submit is not judged on a
  // token that has already been spent.
  useEffect(() => {
    if (!resetSignal || !api.current) return;
    try {
      api.current.reset(widget.current);
    } catch {
      /* a widget that is gone needs no reset */
    }
    tokenSink.current('');
  }, [resetSignal]);

  if (!TURNSTILE_SITE_KEY) return null;
  return <div className="turnstile-slot" ref={holder} />;
}
