import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DoctorProfileEditor } from '../../app/admin/manage/tabs/DoctorProfileEditor';
import { forgetReads } from '../../app/admin/manage/reads';
import { mockFetch } from '../helpers/fetch';

// The doctor's public page, edited from the panel: what it loads, what it saves, and what it refuses to publish.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

const doctor = (over: Record<string, unknown> = {}) => ({
  id: 'd1',
  fullName: 'مني حسن سعد',
  professionalBio: null,
  credentialRef: null,
  photoUrl: null,
  incomeBasis: 'PER_VISIT',
  incomeSharePercent: null,
  userId: null,
  user: null,
  verification: 'VERIFIED',
  specialties: [{ specialty: { id: 's1', nameAr: 'أطفال' } }],
  organizationLinks: [],
  _count: { services: 0 },
  ...over,
});

const saved = (over: Record<string, unknown> = {}) => ({
  published: true,
  publicBio: 'استشاري أطفال',
  yearsExperience: 12,
  specialtyIds: ['s1'],
  photoVersion: null,
  credentials: [{ title: 'بكالوريوس طب', institution: 'جامعة طنطا', year: 2010 }],
  sections: [{ title: 'عن الطبيب', body: 'خبرة طويلة', visible: true }],
  ...over,
});

function panel(profile: unknown, onSave?: (body: Record<string, unknown>) => { status?: number; body?: unknown }) {
  return mockFetch((url, init) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
    const method = init?.method ?? 'GET';
    if (method === 'PATCH') {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return onSave?.(body) ?? { body: saved(body as Record<string, unknown>) };
    }
    if (path === '/manage/doctors/d1/public-profile') return { body: profile };
    return { body: {} };
  });
}

beforeEach(() => {
  forgetReads();
  vi.unstubAllGlobals();
});

async function openEditor() {
  fireEvent.click(screen.getByRole('button', { name: 'إدارة صفحة الطبيب' }));
  await screen.findByRole('heading', { name: 'صفحة الطبيب للمرضى' });
}

describe('the doctor’s public page editor', () => {
  it('loads what is already on the page and shows it for editing', async () => {
    panel(saved());
    render(<DoctorProfileEditor doctor={doctor()} specialties={[]} onSaved={() => {}} />);
    await openEditor();

    expect(screen.getByLabelText('نبذة عن الطبيب')).toHaveValue('استشاري أطفال');
    expect(screen.getByLabelText('سنوات الخبرة')).toHaveValue(12);
    expect(screen.getByLabelText(/نشر صفحة الطبيب للمرضى بعد الحفظ/)).toBeChecked();
  });

  it('says why the page could not be loaded instead of showing an empty form', async () => {
    panel({});
    mockFetch(() => ({ status: 403, body: { messageAr: 'مالكش صلاحية.' } }));
    render(<DoctorProfileEditor doctor={doctor()} specialties={[]} onSaved={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'إدارة صفحة الطبيب' }));

    await screen.findByRole('alert');
    expect(screen.getByRole('alert')).toHaveTextContent('مالكش صلاحية.');
    expect(screen.queryByRole('heading', { name: 'صفحة الطبيب للمرضى' })).toBeNull();
  });

  it('saves the page with the experience as a number, and says whether it is visible to patients', async () => {
    const writes: Array<Record<string, unknown>> = [];
    panel(saved(), (body) => {
      writes.push(body);
      return { body: saved({ ...body, published: true }) };
    });
    render(<DoctorProfileEditor doctor={doctor()} specialties={[]} onSaved={() => {}} />);
    await openEditor();

    fireEvent.change(screen.getByLabelText('نبذة عن الطبيب'), { target: { value: 'استشاري أطفال وحديثي الولادة' } });
    fireEvent.change(screen.getByLabelText('سنوات الخبرة'), { target: { value: '15' } });
    fireEvent.submit(screen.getByRole('button', { name: 'حفظ صفحة الطبيب' }).closest('form')!);

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toMatchObject({
      published: true,
      publicBio: 'استشاري أطفال وحديثي الولادة',
      yearsExperience: 15,
      specialtyIds: ['s1'],
    });
    // The credential year goes as a number, not as the string the field holds.
    expect((writes[0].credentials as Array<Record<string, unknown>>)[0]).toMatchObject({ year: 2010 });
    expect(await screen.findByText('اتحفظت الصفحة وهي ظاهرة للمرضى.')).toBeInTheDocument();
  });

  it('saves an empty experience as nothing rather than as zero', async () => {
    const writes: Array<Record<string, unknown>> = [];
    panel(saved(), (body) => {
      writes.push(body);
      return { body: saved({ ...body }) };
    });
    render(<DoctorProfileEditor doctor={doctor()} specialties={[]} onSaved={() => {}} />);
    await openEditor();

    fireEvent.change(screen.getByLabelText('سنوات الخبرة'), { target: { value: '' } });
    fireEvent.submit(screen.getByRole('button', { name: 'حفظ صفحة الطبيب' }).closest('form')!);

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].yearsExperience).toBeNull();
  });

  it('points at the fields to review when the server rejects the page, and keeps it open', async () => {
    panel(saved(), () => ({ status: 400, body: { message: ['publicBio must be shorter'] } }));
    render(<DoctorProfileEditor doctor={doctor()} specialties={[]} onSaved={() => {}} />);
    await openEditor();

    fireEvent.submit(screen.getByRole('button', { name: 'حفظ صفحة الطبيب' }).closest('form')!);

    await screen.findByRole('alert');
    expect(screen.getByRole('alert')).toHaveTextContent('راجع الحقول');
    expect(screen.getByRole('heading', { name: 'صفحة الطبيب للمرضى' })).toBeInTheDocument();
  });

  it('will not publish a page for a doctor nobody has verified', async () => {
    panel(saved({ published: false }));
    render(<DoctorProfileEditor doctor={doctor({ verification: 'UNVERIFIED' })} specialties={[]} onSaved={() => {}} />);
    await openEditor();

    expect(screen.getByLabelText(/نشر صفحة الطبيب للمرضى بعد الحفظ/)).toBeDisabled();
    expect(screen.getByText('لازم توثّق الطبيب قبل ما تنشر صفحته.')).toBeInTheDocument();
  });
});
