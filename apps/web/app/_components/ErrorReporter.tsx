'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

/**
 * Browser error tracking.
 *
 * A patient whose page breaks sees a blank screen and tells nobody, so the error has to come to us: the message, the
 * route it happened on, and the release that was running. That is what this reports, and nothing else. No session
 * replay, no performance tracing, no cookies, and no personal data: the request body, the query string and the
 * cookies are dropped before anything leaves the browser.
 *
 * It costs a visitor nothing until something actually breaks. The SDK is a heavy download for a page that is mostly
 * read on a phone in a village, so the page only listens for the browser's own error events; the first real error
 * loads the reporter and sends that one error. A visitor who never sees a failure downloads none of it.
 *
 * The free plan is 5,000 errors a month, so the noise that would spend it is filtered here too: the browser-extension
 * errors that are not ours, the failed-fetch errors of a phone losing signal, and the React and Safari messages that
 * mean nothing. With no DSN configured nothing is loaded at all.
 */

const DSN = (process.env.NEXT_PUBLIC_SENTRY_DSN ?? '').trim();
const RELEASE = process.env.NEXT_PUBLIC_RELEASE ?? 'motobas-web';

/** Messages that are never a bug in this site. */
const IGNORE = [
  /ResizeObserver loop/i,
  /^Failed to fetch$/i,
  /^NetworkError when attempting to fetch resource\.?$/i,
  /^Load failed$/i,
  /^The operation was aborted\.?$/i,
  /^The user aborted a request\.?$/i,
  /^AbortError/i,
  /^NEXT_REDIRECT$/,
  /^NEXT_NOT_FOUND$/,
  /^NEXT_HTTP_ERROR_FALLBACK/,
  /hydration failed because the initial UI does not match/i,
  /^Script error\.?$/,
];

/** Errors thrown by an extension or by a script that is not served from this site. */
const NOT_OURS = /^(chrome|moz|safari|safari-web)-extension:\/\/|^chrome:\/\//i;

const ignorable = (message: string, source?: string) => IGNORE.some((pattern) => pattern.test(message)) || NOT_OURS.test(source ?? '');

export default function ErrorReporter() {
  const path = usePathname() ?? '';
  // The route at the moment of the failure, read from a ref so the listeners never need re-binding.
  const route = useRef(path);
  route.current = path;

  useEffect(() => {
    if (!DSN) return;
    let sent = false;

    const send = (message: string, stack?: string, source?: string) => {
      if (sent || !message || ignorable(message, source)) return;
      sent = true;
      void import('@sentry/browser')
        .then((Sentry) => {
          Sentry.init({
            dsn: DSN,
            release: RELEASE,
            environment: process.env.NODE_ENV,
            tracesSampleRate: 0,
            // The report carries the message, the route and the release, and nothing else: no user fields, no
            // cookies, no headers and no query string.
            dataCollection: {
              userInfo: false,
              cookies: false,
              httpHeaders: false,
              httpBodies: [],
              urlQueryParams: false,
              stackFrameVariables: false,
              databaseQueryData: false,
              queues: false,
            },
            maxBreadcrumbs: 0,
            initialScope: { tags: { runtime: 'browser', service: 'motobas-web', route: route.current } },
          });
          const error = new Error(message);
          if (stack) error.stack = stack;
          Sentry.captureException(error);
          return Sentry.flush(2000);
        })
        .catch(() => undefined);
    };

    const onError = (event: ErrorEvent) => {
      const error = event.error as Error | undefined;
      send(String(event.message ?? error?.message ?? ''), error?.stack, event.filename);
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason as { message?: string; stack?: string } | string | undefined;
      if (typeof reason === 'string') send(reason);
      else send(String(reason?.message ?? ''), reason?.stack);
    };

    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  return null;
}
