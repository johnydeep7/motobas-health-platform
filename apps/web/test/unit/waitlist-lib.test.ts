import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * «قايمة الانتظار» على المتصفح: the link this device keeps, and the free notification that tells the patient a time
 * opened. The push plumbing itself (permission, subscription) belongs to `patient-push`, so it is mocked here and what
 * is tested is this module's own decision at each step: what it says when the browser cannot, when the server has no
 * key, when the patient refuses, and what it tells the server once the browser agreed.
 */
type PushConfig = { enabled: boolean; publicKey: string | null };
const pushSupported = vi.fn<() => boolean>(() => true);
const serverConfig = vi.fn<() => Promise<PushConfig>>(async () => ({ enabled: true, publicKey: 'key' }));
const activeRegistration = vi.fn<() => Promise<unknown>>();
const keyBytes = vi.fn<(value: string) => Uint8Array>(() => new Uint8Array([1, 2, 3]));

vi.mock('../../app/_lib/patient-push', () => ({
  pushSupported: () => pushSupported(),
  serverConfig: () => serverConfig(),
  activeRegistration: () => activeRegistration(),
  keyBytes: (value: string) => keyBytes(value),
}));

const { disableWaitlistPush, enableWaitlistPush, forgetWaitlistLink, rememberWaitlistLink, savedWaitlistLink, waitlistPushStatus } =
  await import('../../app/_lib/waitlist');

const link = { entryId: 'entry-1', token: 'tok' };

const subscription = (json: unknown = { endpoint: 'https://push.example/abc', keys: { p256dh: 'p', auth: 'a' } }) => ({
  toJSON: () => json,
  unsubscribe: vi.fn(async () => true),
});

const browser = (permission: NotificationPermission, answer: NotificationPermission = permission) => {
  const requestPermission = vi.fn(async () => answer);
  vi.stubGlobal('Notification', { permission, requestPermission });
  return requestPermission;
};

type FetchReply = { ok: boolean; status: number; json: () => Promise<unknown> };
const posted = () => {
  const fn = vi.fn<(input: unknown, init?: RequestInit) => Promise<FetchReply>>(async () => ({
    ok: true,
    status: 200,
    json: async () => ({}),
  }));
  vi.stubGlobal('fetch', fn);
  return fn;
};

beforeEach(() => {
  window.localStorage.clear();
  pushSupported.mockReturnValue(true);
  serverConfig.mockResolvedValue({ enabled: true, publicKey: 'key' });
});

describe('the link this device keeps', () => {
  it('remembers the pair, hands it back, and forgets it when asked', () => {
    expect(savedWaitlistLink()).toBeNull();
    rememberWaitlistLink(link);
    expect(savedWaitlistLink()).toEqual(link);
    forgetWaitlistLink();
    expect(savedWaitlistLink()).toBeNull();
  });

  it('treats a half-written or unreadable value as nothing kept, never as a broken link', () => {
    window.localStorage.setItem('motobas.waitlist', '{"entryId":"entry-1"}');
    expect(savedWaitlistLink()).toBeNull();
    window.localStorage.setItem('motobas.waitlist', 'not json');
    expect(savedWaitlistLink()).toBeNull();
  });
});

describe('what the form should offer', () => {
  it('offers nothing on a browser that cannot take notifications', async () => {
    pushSupported.mockReturnValue(false);
    expect(await waitlistPushStatus(link)).toBe('unsupported');
  });

  it('offers nothing without a link of its own', async () => {
    expect(await waitlistPushStatus({ entryId: '', token: 'tok' })).toBe('unavailable');
  });

  it('offers nothing while the server holds no key', async () => {
    serverConfig.mockResolvedValue({ enabled: false, publicKey: null });
    expect(await waitlistPushStatus(link)).toBe('unavailable');
  });

  it('says the browser refused, and does not ask again', async () => {
    browser('denied');
    expect(await waitlistPushStatus(link)).toBe('denied');
  });

  it('is on when this device already subscribed, and off when it has not', async () => {
    browser('granted');
    activeRegistration.mockResolvedValue({ pushManager: { getSubscription: async () => subscription() } });
    expect(await waitlistPushStatus(link)).toBe('on');

    activeRegistration.mockResolvedValue({ pushManager: { getSubscription: async () => null } });
    expect(await waitlistPushStatus(link)).toBe('off');
  });

  it('reads a browser that throws as «off» rather than as an error the patient cannot act on', async () => {
    browser('granted');
    activeRegistration.mockRejectedValue(new Error('no service worker'));
    expect(await waitlistPushStatus(link)).toBe('off');
  });
});

describe('turning it on', () => {
  it('does nothing at all on a browser that cannot take notifications', async () => {
    pushSupported.mockReturnValue(false);
    const fetchSpy = posted();
    expect(await enableWaitlistPush(link)).toBe('unsupported');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('says the server cannot take it when it holds no key', async () => {
    serverConfig.mockResolvedValue({ enabled: true, publicKey: null });
    expect(await enableWaitlistPush(link)).toBe('unavailable');
  });

  it('reports a refusal and a dismissal without subscribing', async () => {
    browser('default', 'denied');
    expect(await enableWaitlistPush(link)).toBe('denied');
    browser('default', 'default');
    expect(await enableWaitlistPush(link)).toBe('off');
  });

  it('subscribes, tells the server, and says it is on', async () => {
    const requestPermission = browser('granted');
    const sub = subscription();
    activeRegistration.mockResolvedValue({ pushManager: { getSubscription: async () => null, subscribe: async () => sub } });
    const fetchSpy = posted();

    expect(await enableWaitlistPush(link)).toBe('on');
    expect(requestPermission).toHaveBeenCalled();
    const body = JSON.parse(String(fetchSpy.mock.calls[0][1]?.body));
    expect(body).toEqual({
      entryId: 'entry-1',
      token: 'tok',
      subscription: { endpoint: 'https://push.example/abc', keys: { p256dh: 'p', auth: 'a' } },
    });
  });

  it('reuses a subscription the browser already had instead of making a second one', async () => {
    browser('granted');
    const subscribe = vi.fn();
    activeRegistration.mockResolvedValue({ pushManager: { getSubscription: async () => subscription(), subscribe } });
    posted();
    expect(await enableWaitlistPush(link)).toBe('on');
    expect(subscribe).not.toHaveBeenCalled();
  });

  it('reads a subscription with no keys as an error, not as «on»', async () => {
    browser('granted');
    activeRegistration.mockResolvedValue({
      pushManager: { getSubscription: async () => subscription({ endpoint: 'https://push.example/abc' }) },
    });
    posted();
    expect(await enableWaitlistPush(link)).toBe('error');
  });

  it('says it could not when the server refuses to keep the subscription', async () => {
    browser('granted');
    activeRegistration.mockResolvedValue({ pushManager: { getSubscription: async () => subscription() } });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })),
    );
    expect(await enableWaitlistPush(link)).toBe('error');
  });
});

describe('turning it off', () => {
  it('does nothing on a browser that cannot take notifications', async () => {
    pushSupported.mockReturnValue(false);
    expect(await disableWaitlistPush(link)).toBe('unsupported');
  });

  it('is already off when this device has no subscription', async () => {
    activeRegistration.mockResolvedValue({ pushManager: { getSubscription: async () => null } });
    const fetchSpy = posted();
    expect(await disableWaitlistPush(link)).toBe('off');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('tells the server which endpoint to forget, and then drops it here', async () => {
    const sub = subscription({ endpoint: 'https://push.example/abc' });
    activeRegistration.mockResolvedValue({ pushManager: { getSubscription: async () => sub } });
    const fetchSpy = posted();

    expect(await disableWaitlistPush(link)).toBe('off');
    expect(sub.unsubscribe).toHaveBeenCalled();
    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).toContain('/public/waitlist/reminders/unsubscribe');
    expect(JSON.parse(String(init?.body))).toEqual({ entryId: 'entry-1', token: 'tok', endpoint: 'https://push.example/abc' });
  });

  it('reports a failure as an error rather than pretending the device is off', async () => {
    activeRegistration.mockRejectedValue(new Error('no service worker'));
    expect(await disableWaitlistPush(link)).toBe('error');
  });
});
