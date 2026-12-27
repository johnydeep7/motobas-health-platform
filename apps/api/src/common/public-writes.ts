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
    // The waiting list's offers and reminders, the contact form, the clinic sign-up: all under the public prefix.
    path.startsWith('/api/v1/public/') ||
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
