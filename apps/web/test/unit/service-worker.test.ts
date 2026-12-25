import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The service worker decides what a returning visitor sees after a deploy.
 *
 * Its build output used to be cache-first, and the chunk file names in this build do not change when their contents
 * do, so a visitor who had the site open before a deploy kept the old JavaScript: the page looked current and the code
 * behind it was yesterday's. This runs the real file in a stand-in for the worker's globals and checks which answer
 * wins for a build asset, and that the icons keep their cache-first rule.
 */
// The worker is a static file, so it is read from the app's own directory: vitest runs with apps/web as its cwd.
const source = readFileSync(resolve(process.cwd(), 'public/sw.js'), 'utf8');

type Reply = { body: string };

function loadWorker() {
  const listeners: Record<string, (event: unknown) => void> = {};
  const store = new Map<string, Reply>();
  const caches = {
    open: async () => ({
      match: async (request: { url?: string } | string) => store.get(typeof request === 'string' ? request : (request.url ?? '')),
      put: async (request: { url?: string } | string, response: Reply) => {
        store.set(typeof request === 'string' ? request : (request.url ?? ''), response);
      },
      addAll: async () => undefined,
    }),
    keys: async () => [] as string[],
    delete: async () => true,
  };
  const self = {
    addEventListener: (type: string, fn: (event: unknown) => void) => {
      listeners[type] = fn;
    },
    location: { origin: 'https://motobas.test' },
    skipWaiting: async () => undefined,
    clients: { claim: async () => undefined, matchAll: async () => [], openWindow: async () => undefined },
    registration: { showNotification: async () => undefined },
  };
  // eslint-disable-next-line no-new-func
  new Function('self', 'caches', 'fetch', source)(self, caches, (...args: unknown[]) =>
    (globalThis.fetch as unknown as (...a: unknown[]) => unknown)(...args),
  );
  return { listeners, store };
}

function fetchEvent(url: string, mode = 'no-cors') {
  let answered: Promise<unknown> | undefined;
  return {
    event: {
      request: { url, method: 'GET', mode },
      respondWith: (p: Promise<unknown>) => {
        answered = p;
      },
    },
    answered: () => answered,
  };
}

describe('the service worker', () => {
  it('asks the network for a build asset instead of serving the copy it cached before the deploy', async () => {
    const { listeners, store } = loadWorker();
    const url = 'https://motobas.test/_next/static/chunks/old-build.js';
    store.set(url, { body: 'yesterday' });
    const real = globalThis.fetch;
    globalThis.fetch = (async () => ({ ok: true, type: 'basic', body: 'today' })) as unknown as typeof fetch;
    try {
      const { event, answered } = fetchEvent(url);
      listeners.fetch(event);
      const reply = (await answered()) as { body: string };
      expect(reply.body).toBe('today');
    } finally {
      globalThis.fetch = real;
    }
  });

  it('still answers a build asset from the cache when the phone is offline', async () => {
    const { listeners, store } = loadWorker();
    const url = 'https://motobas.test/_next/static/chunks/offline.js';
    store.set(url, { body: 'cached' });
    const real = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new Error('offline');
    }) as unknown as typeof fetch;
    try {
      const { event, answered } = fetchEvent(url);
      listeners.fetch(event);
      const reply = (await answered()) as { body: string };
      expect(reply.body).toBe('cached');
    } finally {
      globalThis.fetch = real;
    }
  });

  it('keeps the icons on their cache-first rule, because their bytes never change', async () => {
    const { listeners, store } = loadWorker();
    const url = 'https://motobas.test/icons/icon-192.png';
    store.set(url, { body: 'icon' });
    const real = globalThis.fetch;
    let asked = false;
    globalThis.fetch = (async () => {
      asked = true;
      return { ok: true, type: 'basic', body: 'network' };
    }) as unknown as typeof fetch;
    try {
      const { event, answered } = fetchEvent(url);
      listeners.fetch(event);
      const reply = (await answered()) as { body: string };
      expect(reply.body).toBe('icon');
      expect(asked).toBe(false);
    } finally {
      globalThis.fetch = real;
    }
  });
});
