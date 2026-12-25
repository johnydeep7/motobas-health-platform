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
  return { listeners, store, self, caches };
}

/**
 * Loads the real worker with the fetch it should use. The worker takes `fetch` as a parameter, so it is bound when the
 * file runs: swapping globalThis.fetch afterwards would never reach it.
 */
function loadWorkerWith(fetchImpl: (...args: unknown[]) => unknown) {
  const loaded = loadWorker();
  // eslint-disable-next-line no-new-func
  new Function('self', 'caches', 'fetch', source)(loaded.self, loaded.caches, fetchImpl);
  return loaded;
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

/** A response the worker can cache: it calls clone() before putting one copy away. */
const replyWith = (body: string) => ({
  ok: true,
  type: 'basic',
  body,
  clone: () => replyWith(body),
});

describe('the service worker', () => {
  it('asks the network for a build asset instead of serving the copy it cached before the deploy', async () => {
    const url = 'https://motobas.test/_next/static/chunks/old-build.js';
    let asked: RequestInit | undefined;
    // The worker calls fetch with the request and the options; this records the second one.
    const stub = (async (_request: unknown, init?: RequestInit) => {
      asked = init;
      return replyWith('today');
    }) as unknown as (...args: unknown[]) => unknown;
    const { listeners, store } = loadWorkerWith(stub);
    store.set(url, { body: 'yesterday' });
    const { event, answered } = fetchEvent(url);
    listeners.fetch(event);
    const reply = (await answered()) as { body: string };
    expect(reply.body).toBe('today');
    // The browser may still hold a copy stored under the old year-long rule: the request has to revalidate it.
    expect(asked?.cache).toBe('no-cache');
  });

  it('still answers a build asset from the cache when the phone is offline', async () => {
    const url = 'https://motobas.test/_next/static/chunks/offline.js';
    const { listeners, store } = loadWorkerWith(async () => {
      throw new Error('offline');
    });
    store.set(url, { body: 'cached' });
    const { event, answered } = fetchEvent(url);
    listeners.fetch(event);
    const reply = (await answered()) as { body: string };
    expect(reply.body).toBe('cached');
  });

  it('keeps the icons on their cache-first rule, because their bytes never change', async () => {
    const url = 'https://motobas.test/icons/icon-192.png';
    let asked = false;
    const { listeners, store } = loadWorkerWith(async () => {
      asked = true;
      return replyWith('network');
    });
    store.set(url, { body: 'icon' });
    const { event, answered } = fetchEvent(url);
    listeners.fetch(event);
    const reply = (await answered()) as { body: string };
    expect(reply.body).toBe('icon');
    expect(asked).toBe(false);
  });
});
