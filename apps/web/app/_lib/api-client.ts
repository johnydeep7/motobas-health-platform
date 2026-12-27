import { apiBase } from './api-base';

/**
 * The JSON client every page talks to the API with: same credentials, same no-store cache, and the CSRF
 * header the login response hands back. The token lives here instead of once per page, so a page only says
 * which API path it is on and the rest is shared.
 *
 * `extraHeaders` carries the one-off headers a call needs, such as the booking page's idempotency key and
 * its challenge answer. `signal` lets a screen cancel its own reads when it goes away, so a slow answer cannot land on a
 * component that is no longer there. The CSRF header is sent only when a token exists: the public pages never set one,
 * and the API skips the check for public writes anyway (see common/public-writes in the API).
 */
let csrfToken = '';

export const setCsrfToken = (token: string) => {
  csrfToken = token;
};
export const getCsrfToken = () => csrfToken;

export function apiClient(prefix = '') {
  return async (path: string, method = 'GET', body?: unknown, extraHeaders?: Record<string, string>, signal?: AbortSignal) => {
    let res: Response;
    try {
      res = await fetch(`${apiBase}${prefix}${path}`, {
        method,
        credentials: 'include',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          ...(method !== 'GET' && csrfToken ? { 'x-csrf-token': csrfToken } : {}),
          ...extraHeaders,
        },
        body: body ? JSON.stringify(body) : method === 'GET' ? undefined : '{}',
        signal,
      });
    } catch (error) {
      // A request the screen cancelled on its way out is not a failure anyone should hear about: the page asked for it.
      // It is answered the way an unsuccessful call is, so a caller that only checks `ok` needs no second path.
      if ((error as Error)?.name === 'AbortError') return { ok: false, status: 0, data: { code: 'ABORTED' } };
      throw error;
    }
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  };
}
