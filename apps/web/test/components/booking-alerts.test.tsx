import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import BookingAlerts from '../../app/_components/BookingAlerts';

/** A loader that answers the way the admin API does, and remembers what was asked. */
const loader = (body: unknown, ok = true) => {
  const asked: string[] = [];
  return {
    asked,
    api: async (path: string) => {
      asked.push(path);
      return { ok, status: ok ? 200 : 500, data: body };
    },
  };
};

const device = (extra: Record<string, unknown> = {}) => ({
  endpoint: 'https://push.example/abc',
  createdAt: '2026-12-13T00:00:00Z',
  lastSeenAt: '2026-12-13T00:00:00Z',
  lastAttemptAt: '2026-12-13T00:00:00Z',
  lastError: null,
  ...extra,
});

describe("the owner's booking alerts", () => {
  it('says so plainly when the server cannot send at all', async () => {
    const { api } = loader({ enabled: false, publicKey: null, devices: [] });
    const { container } = render(<BookingAlerts api={api} />);
    await waitFor(() => expect(container.textContent).toContain('مش متظبط'));
  });

  it('reads the key from the server and says this browser cannot take alerts when it cannot', async () => {
    const { api, asked } = loader({ enabled: true, publicKey: 'BPublic', devices: [] });
    const { container } = render(<BookingAlerts api={api} />);
    await waitFor(() => expect(asked).toContain('/push'));
    expect(container.textContent).toContain('مش بيدعم الإشعارات');
    expect(container.textContent).toContain('0');
  });

  it('shows a device whose last attempt failed instead of pretending it is fine', async () => {
    const { api } = loader({ enabled: true, publicKey: 'BPublic', devices: [device({ lastError: 'connect ECONNREFUSED' })] });
    const { container } = render(<BookingAlerts api={api} />);
    await waitFor(() => expect(container.textContent).toContain('ECONNREFUSED'));
    expect(container.textContent).toContain('الأجهزة المسجّلة: 1');
  });
});

// A browser that can actually take alerts: a service worker, a push manager, and a permission the owner can grant or
// refuse. jsdom has none of these, so each test installs the smallest one that answers the way a real browser would.
type PushStub = {
  permission?: 'granted' | 'denied' | 'default';
  existing?: boolean;
  subscription?: Record<string, unknown> | null;
  serverOk?: boolean;
  registrationThrows?: boolean;
  sent?: number;
  publicKey?: string | null;
};

function withPush(opts: PushStub = {}) {
  const sent: Array<{ path: string; method: string; body: unknown }> = [];
  const unsubscribe = vi.fn(async () => true);
  const subscribe = vi.fn(async () => opts.subscription ?? subscriptionJson());
  const registration = {
    pushManager: {
      getSubscription: async () => (opts.existing === false ? null : { ...subscriptionJson(), unsubscribe }),
      subscribe,
    },
  };
  const serviceWorker = {
    getRegistration: async () => {
      if (opts.registrationThrows) throw new Error('no worker');
      return opts.existing === false ? null : registration;
    },
    register: async () => registration,
    ready: Promise.resolve(registration),
  };
  Object.defineProperty(navigator, 'serviceWorker', { value: serviceWorker, configurable: true });
  Object.defineProperty(window, 'PushManager', { value: class PushManager {}, configurable: true });
  Object.defineProperty(window, 'Notification', {
    value: { requestPermission: async () => opts.permission ?? 'granted' },
    configurable: true,
  });
  const api = vi.fn(async (path: string, method = 'GET', body?: unknown) => {
    sent.push({ path, method, body });
    if (method === 'GET') {
      return {
        ok: true,
        status: 200,
        data: {
          enabled: true,
          publicKey: opts.publicKey === undefined ? 'BPublic' : opts.publicKey,
          devices: opts.existing === false ? [] : [device()],
        },
      };
    }
    if (path === '/push/test') return { ok: true, status: 200, data: { sent: opts.sent ?? 1 } };
    return { ok: opts.serverOk !== false, status: opts.serverOk === false ? 500 : 200, data: {} };
  });
  return { api, sent, unsubscribe, subscribe };
}

const subscriptionJson = () => ({
  endpoint: 'https://push.example/abc',
  keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
  toJSON() {
    return { endpoint: this.endpoint, keys: this.keys };
  },
});

afterEach(() => {
  delete (navigator as unknown as Record<string, unknown>).serviceWorker;
  delete (window as unknown as Record<string, unknown>).PushManager;
  delete (window as unknown as Record<string, unknown>).Notification;
});

describe("the owner's booking alerts - turning them on", () => {
  it('asks the browser, subscribes, and sends the subscription to the server', async () => {
    const { api, sent, subscribe } = withPush({ existing: false });
    render(<BookingAlerts api={api} />);

    fireEvent.click(await screen.findByRole('button', { name: 'تشغيل التنبيهات على الجهاز ده' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('اتفعّلت التنبيهات على الجهاز ده.');
    expect(subscribe).toHaveBeenCalledTimes(1);
    const post = sent.find((s) => s.path === '/push/subscribe');
    expect(post?.method).toBe('POST');
    expect(post?.body).toEqual({
      subscription: { endpoint: 'https://push.example/abc', keys: { p256dh: 'p256dh-key', auth: 'auth-key' } },
    });
  });

  it('says the browser refused when the permission is not granted, and sends nothing', async () => {
    const { api, sent } = withPush({ existing: false, permission: 'denied' });
    render(<BookingAlerts api={api} />);

    fireEvent.click(await screen.findByRole('button', { name: 'تشغيل التنبيهات على الجهاز ده' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('المتصفح مش سامح بالإشعارات');
    expect(sent.filter((s) => s.method !== 'GET')).toHaveLength(0);
  });

  it('says the server has no key to sign with when it was never set up', async () => {
    const { api } = withPush({ existing: false, publicKey: null });
    render(<BookingAlerts api={api} />);

    fireEvent.click(await screen.findByRole('button', { name: 'تشغيل التنبيهات على الجهاز ده' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('السيرفر مش متظبط لإرسال التنبيهات دلوقتي.');
  });

  it('refuses a subscription the browser did not fill in', async () => {
    const { api, sent } = withPush({ existing: false, subscription: { toJSON: () => ({ endpoint: 'https://push.example/abc' }) } });
    render(<BookingAlerts api={api} />);

    fireEvent.click(await screen.findByRole('button', { name: 'تشغيل التنبيهات على الجهاز ده' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('المتصفح مرجّعش اشتراك صالح. جرب تاني.');
    expect(sent.filter((s) => s.method !== 'GET')).toHaveLength(0);
  });

  it('says the server refused the subscription instead of showing it as on', async () => {
    const { api } = withPush({ existing: false, serverOk: false });
    render(<BookingAlerts api={api} />);

    fireEvent.click(await screen.findByRole('button', { name: 'تشغيل التنبيهات على الجهاز ده' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('السيرفر رفض الاشتراك. جرب تاني.');
    expect(screen.queryByText('مفعّلة على المتصفح ده')).not.toBeInTheDocument();
  });

  it('says the browser could not be set up at all when the worker is missing', async () => {
    const { api } = withPush({ existing: false, registrationThrows: true });
    render(<BookingAlerts api={api} />);

    fireEvent.click(await screen.findByRole('button', { name: 'تشغيل التنبيهات على الجهاز ده' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('مقدرناش نفعّل التنبيهات على المتصفح ده.');
  });
});

describe("the owner's booking alerts - on and off on this device", () => {
  it('knows when this browser is already subscribed, and says so', async () => {
    const { api } = withPush();
    render(<BookingAlerts api={api} />);

    expect(await screen.findByRole('button', { name: 'إيقاف التنبيهات على الجهاز ده' })).toBeInTheDocument();
    expect(screen.getByText('مفعّلة على المتصفح ده')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'تشغيل التنبيهات على الجهاز ده' })).not.toBeInTheDocument();
  });

  it('turns them off here, telling the server and the browser both', async () => {
    const { api, sent, unsubscribe } = withPush();
    render(<BookingAlerts api={api} />);

    fireEvent.click(await screen.findByRole('button', { name: 'إيقاف التنبيهات على الجهاز ده' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('اتقفلت التنبيهات على الجهاز ده.');
    const post = sent.find((s) => s.path === '/push/unsubscribe');
    expect(post?.body).toEqual({ endpoint: 'https://push.example/abc' });
    expect(unsubscribe).toHaveBeenCalled();
  });

  it('will not send a test alert before a device is registered', async () => {
    const { api } = withPush({ existing: false });
    render(<BookingAlerts api={api} />);

    expect(await screen.findByRole('button', { name: 'ابعت تنبيه تجريبي' })).toBeDisabled();
    expect(screen.getByText('مقفولة على المتصفح ده')).toBeInTheDocument();
  });

  it('sends a test alert once a device is there, and says whether it reached one', async () => {
    const { api, sent } = withPush();
    render(<BookingAlerts api={api} />);

    fireEvent.click(await screen.findByRole('button', { name: 'ابعت تنبيه تجريبي' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('اتبعت تنبيه تجريبي.');
    expect(sent.find((s) => s.path === '/push/test')?.method).toBe('POST');
  });

  it('says the test alert reached nothing when the server sent it to no device', async () => {
    const { api } = withPush({ sent: 0 });
    render(<BookingAlerts api={api} />);

    fireEvent.click(await screen.findByRole('button', { name: 'ابعت تنبيه تجريبي' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('التنبيه التجريبي ما وصلش لأي جهاز');
  });
});
