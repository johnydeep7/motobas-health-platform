/**
 * Server-side error tracking for the site itself.
 *
 * The API reports its own errors (see apps/api/src/common/sentry.ts). This file covers the other half: a page that
 * fails to render on the server, and a proxy call that fails before the API ever answers. Without it a 500 on
 * motobas-web.onrender.com leaves nothing behind but a line in Render's log that nobody reads.
 *
 * Next calls `register` once per server instance and `onRequestError` for every server-side error, so one init and
 * one hook cover the whole site. No DSN, no-op.
 */

let started = false;

const release = () => {
  const version = process.env.NEXT_PUBLIC_RELEASE?.trim() || 'motobas-web';
  return version;
};

export async function register(): Promise<void> {
  // The edge runtime cannot run the Node client, and the site has no edge routes that matter here.
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const dsn = (process.env.SENTRY_DSN_WEB ?? process.env.NEXT_PUBLIC_SENTRY_DSN ?? '').trim();
  if (!dsn) return;
  const Sentry = await import('@sentry/node');
  Sentry.init({
    dsn,
    release: release(),
    environment: process.env.SENTRY_ENVIRONMENT?.trim() || process.env.NODE_ENV || 'production',
    tracesSampleRate: 0,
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
    maxBreadcrumbs: 15,
    initialScope: { tags: { runtime: 'server', service: 'motobas-web' } },
    beforeSend(event) {
      delete event.user;
      if (event.request) {
        const url = String(event.request.url ?? '').split('?')[0];
        event.request = { method: event.request.method, url };
      }
      return event;
    },
  });
  started = true;
}

export async function onRequestError(
  error: unknown,
  request: { path?: string; method?: string },
  context: { routePath?: string; routerKind?: string; routeType?: string },
): Promise<void> {
  if (!started) return;
  const Sentry = await import('@sentry/node');
  Sentry.withScope((scope) => {
    scope.setTag('runtime', 'server');
    if (context?.routePath) scope.setTag('route', context.routePath);
    if (request?.method) scope.setTag('method', request.method);
    if (context?.routerKind) scope.setTag('router', context.routerKind);
    Sentry.captureException(error instanceof Error ? error : new Error(String(error)));
  });
}
