import * as Sentry from '@sentry/node';

/**
 * Error tracking for the API.
 *
 * One unhandled server error should arrive somewhere a person can read it, with enough around it to find the line:
 * the route pattern, the release that is running, and the fact that it came from the server rather than a browser.
 * Everything else stays on this side. A booking carries a patient's name and phone number, so the report is built
 * from the route and the error, never from the request body, the query string, the cookies or the authorization
 * header, and any phone number or email address that survives inside an error message is replaced before sending.
 *
 * The free plan is 5,000 errors a month for the whole organisation, so the two kinds of traffic that would burn it
 * without ever being a bug are dropped here: expected client errors (4xx) and requests from bots and monitors.
 *
 * With no SENTRY_DSN set nothing is sent and every helper returns immediately, which is what a local run, a test run
 * and a deployment that has not been given a key all need.
 */

/** What counts as a bot, a crawler or an uptime monitor rather than a patient. */
const BOT_AGENT =
  /(bot|crawler|spider|slurp|scrap|curl|wget|httpclient|python-requests|go-http-client|java\/|libwww|headless|phantomjs|uptime|pingdom|monitor|preview|facebookexternalhit|slackbot|telegrambot|whatsapp|bingbot|googlebot|yandex|baidu|ahrefs|semrush|datadog|newrelic|lighthouse|pagespeed)/i;

const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
/** A run of ten or more digits, optionally spaced or dashed: the shape of a phone number, never of a line number. */
const PHONE = /\+?\d[\d\s().-]{8,}\d/g;

/** A string with anything that could identify a person replaced. Used on messages, never on stack frames. */
export function scrubText(value: string): string {
  return value.replace(EMAIL, '[email]').replace(PHONE, '[number]');
}

/** The release a report belongs to: the app version the deployment reports, plus the commit when the build has one. */
export function sentryRelease(): string {
  const version = process.env.APP_VERSION?.trim() || 'motobas-api';
  const commit = (process.env.RENDER_GIT_COMMIT ?? process.env.GIT_COMMIT ?? '').trim().slice(0, 7);
  return commit ? `${version}@${commit}` : version;
}

let enabled = false;

/** True once a DSN was configured and the client started. */
export const errorTrackingEnabled = () => enabled;

/**
 * Starts the client. Called once from main.ts before Nest is created, so a failure during startup is reported too.
 * Returns whether a DSN was configured, which is also how the filter decides whether to bother building an event.
 */
export function startErrorTracking(): boolean {
  const dsn = process.env.SENTRY_DSN?.trim();
  if (!dsn) return false;
  if (enabled) return true;
  Sentry.init({
    dsn,
    release: sentryRelease(),
    environment: process.env.SENTRY_ENVIRONMENT?.trim() || process.env.NODE_ENV || 'production',
    // No performance tracing and no session tracking: the free plan is for errors, and a trace would cost quota
    // for information the request log already has.
    tracesSampleRate: 0,
    // Nothing that could identify a patient leaves the server. The SDK would otherwise attach the user, cookies,
    // headers, request bodies, query strings and even the local variables of each stack frame, and a local named
    // `patientName` or `phone` is exactly the kind of thing that would ride along without anyone choosing it.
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
    initialScope: { tags: { runtime: 'server', service: 'motobas-api' } },
    beforeSend(event) {
      const status = Number(event.tags?.['http.status'] ?? 0);
      // A 4xx is the API telling a caller they were wrong, not a bug. Only server errors are worth the quota.
      if (status >= 400 && status < 500) return null;
      const agent = String((event.request?.headers as Record<string, unknown> | undefined)?.['user-agent'] ?? '');
      if (agent && BOT_AGENT.test(agent)) return null;
      delete event.user;
      if (event.request) {
        // Keep the method, the path and the user agent; drop the body, the query, the cookies and every header that
        // could carry a credential or a patient's details.
        const url = String(event.request.url ?? '');
        const path = url.split('?')[0];
        event.request = { method: event.request.method, url: path, headers: agent ? { 'user-agent': agent } : {} };
      }
      if (event.message) event.message = scrubText(event.message);
      for (const exception of event.exception?.values ?? []) {
        if (exception.value) exception.value = scrubText(exception.value);
      }
      return event;
    },
  });
  enabled = true;
  return true;
}

/** Reports one server error with the context that makes it actionable. A no-op when no DSN is configured. */
export function captureServerError(exception: unknown, context: { route?: string; method?: string; status?: number }): void {
  if (!enabled) return;
  Sentry.withScope((scope) => {
    scope.setTag('runtime', 'server');
    if (context.route) scope.setTag('route', context.route);
    if (context.method) scope.setTag('method', context.method);
    if (context.status) scope.setTag('http.status', String(context.status));
    Sentry.captureException(exception instanceof Error ? exception : new Error(String(exception)));
  });
}
