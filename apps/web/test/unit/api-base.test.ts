// @vitest-environment node
// The module decides at import time whether it is on the server or in a browser, so this runs in
// plain Node: a stubbed `window` is the browser case, no `window` at all is the server case.
import { afterEach, describe, expect, it, vi } from 'vitest';

/** The module decides once, at import time, whether it is running on the server or in a browser. */
async function load(env: string | undefined, inBrowser: boolean) {
  vi.resetModules();
  delete process.env.API_INTERNAL_URL;
  if (env !== undefined) vi.stubEnv('API_INTERNAL_URL', env);
  if (inBrowser) vi.stubGlobal('window', {});
  return import('../../app/_lib/api-base');
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('apiBase', () => {
  it('uses the internal API address during server rendering', async () => {
    const { apiBase } = await load('http://api:4000', false);
    expect(apiBase).toBe('http://api:4000/api/v1');
  });

  it('falls back to the local API when no internal address is set', async () => {
    const { apiBase } = await load(undefined, false);
    expect(apiBase).toBe('http://localhost:4000/api/v1');
  });

  it('calls the site own origin from the browser, so the session cookie stays first-party', async () => {
    const { apiBase } = await load('http://api:4000', true);
    expect(apiBase).toBe('/api/v1');
  });
});
