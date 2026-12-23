import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import PatientReminders from '../../app/_components/PatientReminders';
import { mockFetch, urls } from '../helpers/fetch';

const START = new Date(Date.now() + 30 * 3_600_000).toISOString();
const reference = 'MTB-1234567890';
const token = 't'.repeat(48);

/** A browser that supports push, with a subscription it does not have yet. */
function browserWithPush({ permission = 'default' as NotificationPermission, subscribed = false } = {}) {
  const subscription = {
    endpoint: 'https://push.example/device-1',
    toJSON: () => ({ endpoint: 'https://push.example/device-1', keys: { p256dh: 'p'.repeat(40), auth: 'a'.repeat(24) } }),
    unsubscribe: vi.fn(async () => true),
  };
  const pushManager = {
    getSubscription: vi.fn(async () => (subscribed ? subscription : null)),
    subscribe: vi.fn(async () => subscription),
  };
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      getRegistration: async () => ({ pushManager }),
      register: async () => ({ pushManager }),
      ready: Promise.resolve({ pushManager }),
    },
  });
  vi.stubGlobal('PushManager', class {});
  const requestPermission = vi.fn(async () => permission);
  vi.stubGlobal('Notification', Object.assign(class {}, { permission, requestPermission }));
  return { subscription, pushManager, requestPermission };
}

const config = (enabled: boolean) => ({ body: { enabled, publicKey: enabled ? 'B'.repeat(80) : null } });

describe('the reminder offer on a booking', () => {
  it('stays out of the way in a browser that cannot take reminders', async () => {
    mockFetch(() => config(true));
    const { container } = render(<PatientReminders reference={reference} token={token} start={START} />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it('stays hidden when the server has no key pair configured', async () => {
    browserWithPush();
    mockFetch(() => config(false));
    const { container } = render(<PatientReminders reference={reference} token={token} start={START} />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it('turns the reminder on in one tap and tells the server', async () => {
    const browser = browserWithPush({ permission: 'granted' });
    const api = mockFetch((url) => (url.endsWith('/public/patient-reminders/subscribe') ? { body: { ok: true } } : config(true)));
    render(<PatientReminders reference={reference} token={token} start={START} />);

    fireEvent.click(await screen.findByRole('button', { name: 'فعّل تذكير الميعاد' }));

    expect(await screen.findByText(/التذكير مفعّل على هذا الجهاز/)).toBeInTheDocument();
    expect(browser.requestPermission).toHaveBeenCalled();
    expect(browser.pushManager.subscribe).toHaveBeenCalled();
    const subscribe = api.calls.find((c) => c.url.endsWith('/subscribe'));
    expect(subscribe).toBeTruthy();
    const body = JSON.parse(String(subscribe?.init?.body)) as {
      publicReference: string;
      manageToken: string;
      subscription: { endpoint: string };
    };
    expect(body.publicReference).toBe(reference);
    expect(body.manageToken).toBe(token);
    expect(body.subscription.endpoint).toBe('https://push.example/device-1');
  });

  it('explains a browser that has refused notifications, instead of asking again', async () => {
    browserWithPush({ permission: 'denied' });
    mockFetch(() => config(true));
    render(<PatientReminders reference={reference} token={token} start={START} />);
    expect(await screen.findByText(/المتصفح يرفض إشعارات الموقع/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'فعّل تذكير الميعاد' })).not.toBeInTheDocument();
  });

  it('shows a device that is already on, and turns it off again', async () => {
    const browser = browserWithPush({ permission: 'granted', subscribed: true });
    const api = mockFetch((url) => (url.endsWith('/unsubscribe') ? { body: { ok: true } } : config(true)));
    render(<PatientReminders reference={reference} token={token} start={START} />);

    fireEvent.click(await screen.findByRole('button', { name: 'أوقف التذكير' }));

    expect(await screen.findByRole('button', { name: 'فعّل تذكير الميعاد' })).toBeInTheDocument();
    expect(browser.subscription.unsubscribe).toHaveBeenCalled();
    expect(urls(api.calls).some((u) => u.endsWith('/unsubscribe'))).toBe(true);
  });

  it('has nothing to offer before an appointment time exists', async () => {
    browserWithPush({ permission: 'granted' });
    mockFetch(() => config(true));
    const { container } = render(<PatientReminders reference={reference} token={token} start={null} />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});
