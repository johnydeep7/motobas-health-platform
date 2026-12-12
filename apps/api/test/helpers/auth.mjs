// Signing in over HTTP, once.
//
// Nine integration files carried their own copy of this function, and twenty typed the same test password into
// the file, in the fixture that hashes it and again in every login call. When the login response changed shape
// the change had to be made nine times, and the copies had already drifted: one took the password without a
// default, one posted through a file-local helper, one named its argument `identifier`.
//
// The cookie login returns what the caller needs to keep calling the API as that user:
//
//   const staff = await login(API, owner.email);
//   await call(staff, 'GET', '/organizations');            // staff.cookie and staff.csrf are on the session
//
// The mobile login answers with a bearer token instead of cookies, so it is its own function rather than a
// fourth variant of this one.

/** The password every fixture user is created with. Import it instead of typing the string into a file. */
export const TEST_PASSWORD = 'Correct-Horse-9';

/** The cookie session a browser gets: the status, the cookie header to send back, and the CSRF token. */
export async function login(API, identifier, password = TEST_PASSWORD) {
  const r = await fetch(API + '/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ identifier, password }),
  });
  const cookies = r.headers.getSetCookie().map((c) => c.split(';')[0]);
  const csrf = cookies.find((c) => c.startsWith('motobas_csrf='))?.split('=')[1];
  return { status: r.status, cookie: cookies.join('; '), csrf };
}

/** The token the mobile app gets, for the tests that call the API the way the app does. */
export async function loginToken(API, identifier, password = TEST_PASSWORD) {
  const r = await fetch(API + '/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-client-type': 'mobile' },
    body: JSON.stringify({ identifier, password }),
  });
  const body = await r.json();
  return body.accessToken;
}
