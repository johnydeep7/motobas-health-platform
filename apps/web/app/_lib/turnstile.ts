'use client';

/**
 * Cloudflare Turnstile on the booking page.
 *
 * The page renders the widget and keeps the token it hands back, if it hands one back at all. Submitting never waits
 * for it: a slow network, a blocked script, an old browser, a widget that errors and a patient who presses the button
 * in the first second all end the same way, with the booking sent without a token and accepted on the limits the API
 * already applies. Turnstile is evidence for the server, never a gate for the patient.
 *
 * The script is loaded after the page is interactive, so it never delays the form.
 */

export const TURNSTILE_SITE_KEY = (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '').trim();

const SCRIPT_ID = 'cf-turnstile-script';
const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
/** A widget that has not loaded in this long is not going to answer this visit. */
const LOAD_TIMEOUT_MS = 8000;

export type TurnstileApi = {
  render: (target: HTMLElement, options: Record<string, unknown>) => string | undefined;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let pending: Promise<TurnstileApi | null> | null = null;

/** Loads Cloudflare's script once per page. Resolves null instead of rejecting: no widget is not an error here. */
export function loadTurnstile(): Promise<TurnstileApi | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (pending) return pending;
  pending = new Promise<TurnstileApi | null>((resolve) => {
    let settled = false;
    const finish = (api: TurnstileApi | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(api);
    };
    const timer = setTimeout(() => finish(window.turnstile ?? null), LOAD_TIMEOUT_MS);
    const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener('load', () => finish(window.turnstile ?? null), { once: true });
      existing.addEventListener('error', () => finish(null), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.id = SCRIPT_ID;
    script.src = SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.addEventListener('load', () => finish(window.turnstile ?? null), { once: true });
    script.addEventListener('error', () => finish(null), { once: true });
    document.head.appendChild(script);
  });
  return pending;
}
