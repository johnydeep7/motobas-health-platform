/**
 * Which writes a stranger may make, and the one decision the CSRF middleware takes about them.
 *
 * The CSRF check exists to stop another site from acting with a visitor's cookies. It is only needed when a request
 * carries a session: a request with no cookie cannot be riding anyone's login. So the rule is two questions — is this
 * one of the writes the public makes, and does this browser hold a session at all — and both of them live here, away
 * from the middleware, so a path added to the public site cannot be forgotten by the one list that decides.
 *
 * The mistake this file exists to prevent: a public page worked for a visitor with no cookies and answered
 * «CSRF validation failed» for a returning patient — anyone who had booked before, or the owner checking his own site
 * while signed in as staff. The tests below cover both browsers, because a test that only ever runs as a stranger
 * cannot see it.
 */

/** Methods that change something. A read never needs the check. */
export const UNSAFE_METHODS: ReadonlySet<string> = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * The patient's door reads the device cookie, never the session: someone who happens to be signed in as staff or as an
 * admin on the same browser — the owner checking his own site, a receptionist on the clinic's laptop — must not be
 * turned away by CSRF on the way in. The paths behind the door (/patient/devices, /patient/identities) do read the
 * session and stay protected.
 */
export function isPatientDoorPath(path: string): boolean {
  return path === '/api/v1/patient/entry' || path.startsWith('/api/v1/patient/verify/');
}

/** A claim is a public write like a booking: no session, no cookie read, rate limited by address. */
export function isClaimPath(path: string): boolean {
  return path.startsWith('/api/v1/directory/listings/') && path.endsWith('/claim');
}

/**
 * The writes a patient makes under the public prefix, named one by one.
 *
 * `/api/v1/public/` also holds the read-only controllers behind the site's own pages (site appearance, texts, legal
 * settings, the homepage blocks, the rules). They have no writes of their own — the panel writes those through
 * `/api/v1/platform-admin/manage/` — but a prefix that exempts everything under it would exempt the next write somebody
 * adds there too, and nothing would say so. So the patient's writes are listed: a new one is a line in this list, and a
 * write added anywhere else stays behind the CSRF check until someone decides otherwise.
 */
export const PUBLIC_PATIENT_WRITES: ReadonlySet<string> = new Set([
  '/api/v1/public/contact',
  '/api/v1/public/partner',
  '/api/v1/public/clinic-signup',
  '/api/v1/public/patient-reminders/subscribe',
  '/api/v1/public/patient-reminders/unsubscribe',
  '/api/v1/public/patient-visit-attachments',
  '/api/v1/public/patient-visit-attachments/file',
  '/api/v1/public/patient-visit-attachments/consent',
  '/api/v1/public/patient-visit-attachments/withdraw',
  '/api/v1/public/patient-follow-up',
  // «طلب تحليل»: a patient asks a laboratory for a test from its own page. No account, no code, no session.
  '/api/v1/public/lab-requests',
  '/api/v1/public/patient-follow-up/cancel',
]);

/** The patient's writes whose last part is the offer's or the browser's own id, so they are matched by their stem. */
export const PUBLIC_PATIENT_PREFIXES: readonly string[] = ['/api/v1/public/waitlist/offers/', '/api/v1/public/waitlist/reminders/'];

/** Is this one of the writes a patient makes with no account? */
export function isPublicPatientWrite(path: string): boolean {
  // A trailing slash names the same write: the set is matched without it, so an older client that sends one is not
  // refused a write the site makes without it. The stems keep matching the path as it came.
  const exact = path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
  return PUBLIC_PATIENT_WRITES.has(exact) || PUBLIC_PATIENT_PREFIXES.some((prefix) => path.startsWith(prefix));
}

/**
 * The writes the public site makes, each one with what it carries instead of a session: a booking's own form, a
 * booking's management token, a waiting-list entry's secret, a device's subscription, a claim, a counter.
 */
export function isPublicWritePath(path: string): boolean {
  return (
    // The booking itself, and everything a patient does to it from the link they were given.
    path === '/api/v1/bookings' ||
    path.startsWith('/api/v1/bookings/manage/') ||
    path.startsWith('/api/v1/bookings/otp/') ||
    // «قايمة الانتظار»: joining and reading your place, both carrying entryId + token and never a session.
    path.startsWith('/api/v1/bookings/waitlist') ||
    // The counters the public site reports: a page view, a search, a booking started. No name, no number, no text
    // about a person — and a signed-in visitor's page views are worth exactly as much as a stranger's.
    path === '/api/v1/analytics/track' ||
    path === '/api/v1/analytics/track-batch' ||
    // The patient's own writes under the public prefix: the contact form, the clinic sign-up, the visit attachments,
    // the follow-up, the browser's reminders and the waiting list's offers.
    isPublicPatientWrite(path) ||
    isPatientDoorPath(path) ||
    isClaimPath(path)
  );
}

/**
 * Does this request have to pass the CSRF check? True only for a write that changes something behind a session.
 *
 * `isLogin` is separate because the login endpoints carry the password in the body and set fresh cookies, so a stale
 * session cookie must not block them.
 */
export function needsCsrfCheck(input: {
  path: string;
  method: string;
  isLogin: boolean;
  hasSession: boolean;
  hasAdminSession: boolean;
}): boolean {
  if (!UNSAFE_METHODS.has(input.method)) return false;
  if (input.isLogin) return false;
  if (isPublicWritePath(input.path)) return false;
  return input.hasSession || input.hasAdminSession;
}
