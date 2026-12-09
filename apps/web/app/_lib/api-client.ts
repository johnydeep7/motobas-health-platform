import { apiBase } from './api-base';

/**
 * The JSON client every panel page talks to the API with: same credentials, same no-store cache, and the CSRF
 * header the login response hands back. The token lives here instead of once per page, so a page only says which
 * API path it is on and the rest is shared.
 */
let csrfToken = '';

export const setCsrfToken = (token: string) => { csrfToken = token; };
export const getCsrfToken = () => csrfToken;

export function apiClient(prefix = '') {
  return async (path: string, method = 'GET', body?: unknown) => {
    const res = await fetch(`${apiBase}${prefix}${path}`, {
      method, credentials: 'include', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', ...(method !== 'GET' ? { 'x-csrf-token': csrfToken } : {}) },
      body: body ? JSON.stringify(body) : method === 'GET' ? undefined : '{}',
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  };
}
