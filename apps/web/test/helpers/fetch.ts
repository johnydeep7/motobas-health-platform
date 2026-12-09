import { vi } from 'vitest';

export type FetchReply = { status?: number; body?: unknown };

/**
 * Stub global fetch with a handler keyed on the request URL, and keep every call so a test can
 * assert what the page asked for. Anything the handler does not know returns 200 with `{}`.
 */
export function mockFetch(handler: (url: string, init?: RequestInit) => FetchReply | undefined = () => undefined) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fn = vi.fn(async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    const reply = handler(url, init) ?? { body: {} };
    const status = reply.status ?? 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => reply.body ?? {},
      text: async () => JSON.stringify(reply.body ?? {}),
      headers: new Headers(),
    } as unknown as Response;
  });
  vi.stubGlobal('fetch', fn);
  return { fn, calls };
}

export const urls = (calls: Array<{ url: string }>) => calls.map((c) => c.url);
