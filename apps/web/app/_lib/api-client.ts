import { apiBase } from './api-base';

/**
 * The JSON client every page talks to the API with: same credentials, same no-store cache, and the CSRF
 * header the login response hands back. The token lives here instead of once per page, so a page only says
 * which API path it is on and the rest is shared.
 *
 * `extraHeaders` carries the one-off headers a call needs, such as the booking page's idempotency key and
 * its challenge answer. The CSRF header is sent only when a token exists: the public pages never set one,
 * and the API skips the check for public writes anyway (see isPublicWrite in apps/api/src/main.ts).
 */
let csrfToken = '';

export const setCsrfToken = (token: string) => {
  csrfToken = token;
};
export const getCsrfToken = () => csrfToken;

export function apiClient(prefix = '') {
  return async (path: string, method = 'GET', body?: unknown, extraHeaders?: Record<string, string>) => {
    const res = await fetch(`${apiBase}${prefix}${path}`, {
      method,
      credentials: 'include',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        ...(method !== 'GET' && csrfToken ? { 'x-csrf-token': csrfToken } : {}),
        ...extraHeaders,
      },
      body: body ? JSON.stringify(body) : method === 'GET' ? undefined : '{}',
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  };
}
