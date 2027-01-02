import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import AutomationPanel from '../../app/_components/AutomationPanel';

// «حالة الأتمتة»: whether the channels the automations need are on, what is queued and what failed, when each
// background job last ran, and the numbers for a chosen day. The panel talks to the platform through the `call` it is
// given, so a test answers it and reads exactly what it sent.

type Reply = { ok: boolean; data: unknown };

const status = (over: Record<string, unknown> = {}) => ({
  generatedAt: '2026-12-23T21:00:00.000Z',
  database: { ok: true, latencyMs: 12 },
  channels: {
    messaging: { provider: 'WHATSAPP', canDeliver: true, note: 'الرقم متوصل.' },
    push: { provider: 'WEB_PUSH', enabled: true, note: 'المفاتيح متظبطة.' },
    whatsapp: {
      enabled: false,
      ready: false,
      missing: [],
      note: 'واتساب مقفول. الرسايل بتتسجل في الطابور ومفيش أي اتصال بـMeta.',
      templates: [
        {
          event: 'BOOKING_CONFIRMED',
          name: 'booking_confirmed_ar',
          language: 'ar',
          category: 'UTILITY',
          bodyAr: 'حجزك في {{1}} اتأكد. الميعاد: {{2}}. رقم الحجز: {{3}}.',
          preview: 'حجزك في عيادة النور اتأكد.',
        },
      ],
    },
  },
  outbox: {
    queued: 3,
    held: 0,
    dead: 1,
    retrying: 2,
    sent24h: 40,
    failed24h: 4,
    noChannel24h: 5,
    lastErrors: [],
  },
  reminders: { due24h: 6, createdLessThan3hAgo: 2 },
  push: { provider: 'WEB_PUSH', enabled: true, note: 'المفاتيح متظبطة.', devices: 4 },
  jobs: [{ name: 'booking-expiry', at: new Date().toISOString(), ok: true }],
  processStartedAt: new Date().toISOString(),
  lastDigest: { date: '2026-12-23', savedAt: new Date().toISOString() },
  alerts: [],
  ...over,
});

const digest = (over: Record<string, unknown> = {}) => ({
  date: '2026-12-23',
  bookings: { created: 10, confirmed: 7, cancelled: 1, expired: 1, pending: 1 },
  visits: { scheduled: 8, completed: 5, noShow: 1, cancelled: 2 },
  newPlaces: 2,
  newOrganizations: 1,
  newPatients: 6,
  notifications: { remindersSent: 12, failed: 2, noChannel: 1, held: 0, queued: 3 },
  topClinics: [],
  today: { upcoming: 4 },
  ...over,
});

function stub(opts: { status?: Reply; digest?: Reply } = {}) {
  const asks: string[] = [];
  const call = vi.fn(async (path: string): Promise<Reply> => {
    asks.push(path);
    if (path.startsWith('/automation/status')) return opts.status ?? { ok: true, data: status() };
    return opts.digest ?? { ok: true, data: digest() };
  });
  return { call, asks };
}

describe('«حالة الأتمتة» - what the platform is doing', () => {
  it('says the automations are quiet when nothing tripped', async () => {
    const { call } = stub();
    render(<AutomationPanel call={call} />);

    expect(await screen.findByText('مفيش إنذارات. كل حاجة شغالة.')).toBeInTheDocument();
    expect(call).toHaveBeenCalledWith('/automation/status', 'GET', undefined, expect.any(AbortSignal));
    expect(call).toHaveBeenCalledWith('/automation/digest', 'GET', undefined, expect.any(AbortSignal));
  });

  it('lists what tripped, worst first as the API orders it, with the sentence that explains it', async () => {
    const { call } = stub({
      status: {
        ok: true,
        data: status({
          alerts: [
            { code: 'DB', severity: 'ERROR', title: 'قاعدة البيانات', detail: 'مش مستجيبة من 5 دقايق' },
            { code: 'PUSH', severity: 'WARNING', title: 'إشعارات الموبايل', detail: 'مفاتيح مش متظبطة' },
            { code: 'INFO', severity: 'INFO', title: 'ملاحظة', detail: 'كل حاجة تمام' },
          ],
        }),
      },
    });
    render(<AutomationPanel call={call} />);

    const items = await screen.findAllByRole('listitem');
    expect(items[0]).toHaveTextContent('🔴 قاعدة البيانات');
    expect(items[0]).toHaveTextContent('مش مستجيبة من 5 دقايق');
    expect(items[1]).toHaveTextContent('🟡 إشعارات الموبايل');
    expect(items[2]).toHaveTextContent('ℹ️ ملاحظة');
    expect(screen.queryByText('مفيش إنذارات. كل حاجة شغالة.')).not.toBeInTheDocument();
  });

  it('shows each channel, whether it can deliver, and the devices behind the push one', async () => {
    const { call } = stub({
      status: {
        ok: true,
        data: status({
          channels: {
            messaging: { provider: 'WHATSAPP', canDeliver: false, note: 'الرقم مش متوصل.' },
            push: { provider: 'WEB_PUSH', enabled: true, note: '' },
            whatsapp: {
              enabled: false,
              ready: false,
              missing: [],
              note: 'واتساب مقفول. الرسايل بتتسجل في الطابور ومفيش أي اتصال بـMeta.',
              templates: [],
            },
          },
          reminders: { due24h: 6, createdLessThan3hAgo: 2 },
        }),
      },
    });
    render(<AutomationPanel call={call} />);

    expect(await screen.findByRole('heading', { name: /رسائل المرضى/ })).toHaveTextContent('متوقفة');
    expect(screen.getByText('القناة: WHATSAPP')).toBeInTheDocument();
    expect(screen.getByText('الرقم مش متوصل.')).toBeInTheDocument();
    expect(screen.getByText(/تذكيرات مستحقة في 24 ساعة/)).toHaveTextContent(
      'تذكيرات مستحقة في 24 ساعة: ٦ · منها حجوزات جديدة (أقل من 3 ساعات): ٢',
    );
    expect(screen.getByRole('heading', { name: /إشعارات الموبايل/ })).toHaveTextContent('شغالة');
    expect(screen.getByText(/أجهزة مسجلة: ٤/)).toBeInTheDocument();
  });

  it('counts the message queue, and names the errors that keep coming back', async () => {
    const { call } = stub({
      status: {
        ok: true,
        data: status({ outbox: { ...status().outbox, lastErrors: [{ error: 'ECONNREFUSED', n: 3 }] } }),
      },
    });
    render(<AutomationPanel call={call} />);

    expect(await screen.findByText(/في الانتظار: ٣/)).toHaveTextContent(
      'في الانتظار: ٣ · مشتبكة على واتساب: ٠ · وقفت بعد 6 محاولات: ١ · بتعيد المحاولة: ٢ · اتقالت: ٤٠ · فشلت: ٤ · مفيش قناة: ٥',
    );
    expect(screen.getByText('ECONNREFUSED — ٣ مرة')).toBeInTheDocument();
  });

  it('names each background job in Arabic and says how long ago it ran', async () => {
    const { call } = stub();
    render(<AutomationPanel call={call} />);

    expect(await screen.findByText(/إغلاق الحجوزات المنتهية/)).toHaveTextContent('✅ إغلاق الحجوزات المنتهية — آخر تشغيل دلوقتي');
    expect(screen.getByText(/قاعدة البيانات: شغالة/)).toHaveTextContent('قاعدة البيانات: شغالة (١٢ مللي ثانية)');
  });

  it('says no job has run since the service started, with how long that has been', async () => {
    const { call } = stub({
      status: { ok: true, data: status({ jobs: [], processStartedAt: new Date(Date.now() - 5 * 60_000).toISOString(), lastDigest: null }) },
    });
    render(<AutomationPanel call={call} />);

    expect(await screen.findByText(/لسه مفيش وظيفة اشتغلت/)).toHaveTextContent('لسه مفيش وظيفة اشتغلت من آخر تشغيل للخدمة (من 5 دقيقة).');
    expect(screen.getByText(/قاعدة البيانات/)).toHaveTextContent('آخر تقرير محفوظ: مفيش');
  });

  it('says the status could not be read, and still shows the day it did get', async () => {
    const { call } = stub({ status: { ok: false, data: {} } });
    render(<AutomationPanel call={call} />);

    expect(await screen.findByText('مقدرناش نحمّل حالة الأتمتة.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'الإنذارات' })).not.toBeInTheDocument();
    // The digest is a separate call: losing the status does not lose the numbers.
    expect(screen.getByRole('heading', { name: 'تقرير يوم 2026-12-23' })).toBeInTheDocument();
  });
});

describe('«حالة الأتمتة» - the day', () => {
  it('shows the numbers for the day the API sent back', async () => {
    const { call } = stub();
    render(<AutomationPanel call={call} />);

    expect(await screen.findByRole('heading', { name: 'تقرير يوم 2026-12-23' })).toBeInTheDocument();
    // «حجوزات جديدة» also appears in the reminders line above, so the day's own line is picked by how it starts.
    const line = (start: string) => screen.getByText((_, el) => el?.tagName === 'P' && (el.textContent ?? '').startsWith(start));
    expect(line('حجوزات جديدة')).toHaveTextContent('حجوزات جديدة: ١٠ · مؤكدة: ٧ · ملغية: ١ · منتهية: ١ · مستنية رد: ١');
    expect(line('زيارات اليوم')).toHaveTextContent('زيارات اليوم: ٨ · تمت: ٥ · لم يحضر: ١ · ملغية: ٢');
    expect(line('أماكن جديدة')).toHaveTextContent('أماكن جديدة: ٢ · عيادات جديدة: ١ · مرضى جدد: ٦');
    expect(line('تذكيرات اتبعتت')).toHaveTextContent('تذكيرات اتبعتت: ١٢ · فشلت: ٢ · مفيش قناة: ١ · مشتبكة: ٠ · لسه في الطابور: ٣');
    expect(line('مواعيد النهاردة الجاية')).toHaveTextContent('مواعيد النهاردة الجاية: ٤');
  });

  it('ranks the clinics that took the most bookings, and leaves the list out when there are none', async () => {
    const busy = stub({
      digest: {
        ok: true,
        data: digest({
          topClinics: [
            { name: 'عيادة النور', bookings: 4 },
            { name: 'عيادة الشفا', bookings: 2 },
          ],
        }),
      },
    });
    const view = render(<AutomationPanel call={busy.call} />);
    expect(await screen.findByRole('heading', { name: 'أكثر العيادات حجزًا' })).toBeInTheDocument();
    expect(screen.getByText('عيادة النور — ٤')).toBeInTheDocument();
    view.unmount();

    const quiet = stub();
    render(<AutomationPanel call={quiet.call} />);
    await screen.findByRole('heading', { name: 'تقرير يوم 2026-12-23' });
    expect(screen.queryByRole('heading', { name: 'أكثر العيادات حجزًا' })).not.toBeInTheDocument();
  });

  it('asks again for the day it is showing, and for the day picked', async () => {
    const { call, asks } = stub();
    render(<AutomationPanel call={call} />);
    await screen.findByRole('heading', { name: 'تقرير يوم 2026-12-23' });

    // The day from the API is already in the picker, so «اعرض اليوم» is ready without opening a calendar.
    const show = screen.getByRole('button', { name: 'اعرض اليوم' });
    expect(show).toBeEnabled();
    fireEvent.click(show);
    await waitFor(() => expect(asks).toContain('/automation/digest?date=2026-12-23'));

    fireEvent.click(screen.getByRole('button', { name: 'تحديث' }));
    await waitFor(() => expect(asks.filter((a) => a === '/automation/digest').length).toBeGreaterThanOrEqual(1));
    expect(asks.filter((a) => a === '/automation/status').length).toBeGreaterThanOrEqual(2);
  });

  it('shows the work while it refreshes, so a second press cannot stack up', async () => {
    let release: (v: Reply) => void = () => {};
    const call = vi.fn(
      async (path: string): Promise<Reply> =>
        new Promise<Reply>((resolve) => {
          if (path.startsWith('/automation/status')) release = resolve;
          else resolve({ ok: true, data: digest() });
        }),
    );
    render(<AutomationPanel call={call} />);

    const refresh = await screen.findByRole('button', { name: 'بيحدّث…' });
    expect(refresh).toBeDisabled();
    expect(screen.getByRole('button', { name: 'اعرض اليوم' })).toBeDisabled();

    // Once the answer lands, the two buttons come back and can be pressed again.
    await act(async () => {
      release({ ok: true, data: status() });
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'تحديث' })).toBeEnabled());
  });
});
