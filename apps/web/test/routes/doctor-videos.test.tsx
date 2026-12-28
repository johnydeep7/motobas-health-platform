import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import DoctorPage from '../../app/doctor/[id]/page';
import SearchPage from '../../app/search/page';
import DoctorVideosPanel from '../../app/_components/DoctorVideosPanel';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const id = '9b58a780-d1cb-4f35-9bad-2d0f84a3820f';
const video = {
  id: '11111111-1111-4111-8111-111111111111',
  videoId: 'dQw4w9WgXcQ',
  titleAr: 'كلمة عن العيادة',
  posterUrl: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
  watchUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
};
const profile = {
  id,
  fullName: 'سارة المثال',
  specialties: ['أطفال'],
  publicBio: null,
  yearsExperience: null,
  credentials: [],
  sections: [],
  photoPath: null,
  branches: [],
};

describe('a video on the doctor’s page', () => {
  it('draws a preview picture and one play button, and asks YouTube for nothing until it is pressed', async () => {
    const { calls } = mockFetch((url) =>
      url.endsWith(`/directory/doctors/${id}`) ? { body: { ...profile, videos: [video] } } : undefined,
    );
    render(await DoctorPage({ params: Promise.resolve({ id }) }));
    expect(screen.getByRole('heading', { name: 'فيديوهات الطبيب' })).toBeInTheDocument();
    expect(screen.getByText('كلمة عن العيادة')).toBeInTheDocument();
    // The picture is YouTube's own thumbnail, and it is the only thing fetched from there.
    expect(screen.getByRole('button', { name: 'تشغيل الفيديو: كلمة عن العيادة' })).toBeInTheDocument();
    expect(document.querySelector('iframe')).toBeNull();
    expect(document.body.innerHTML).not.toContain('youtube-nocookie.com');
    expect(calls.some((call) => call.url.includes('youtube'))).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'تشغيل الفيديو: كلمة عن العيادة' }));
    const frame = document.querySelector('iframe');
    expect(frame?.getAttribute('src')).toContain('/embed/dQw4w9WgXcQ');
    expect(frame?.getAttribute('src')).toContain('autoplay=1');
  });

  it('shows nothing at all while the owner’s switch is off, because the API sends no videos', async () => {
    mockFetch((url) => (url.endsWith(`/directory/doctors/${id}`) ? { body: { ...profile, videos: [] } } : undefined));
    render(await DoctorPage({ params: Promise.resolve({ id }) }));
    expect(screen.queryByRole('heading', { name: 'فيديوهات الطبيب' })).not.toBeInTheDocument();
  });

  it('marks a doctor who has a video on his card in the search results', async () => {
    mockFetch((url) =>
      url.includes('/directory/doctors?')
        ? { body: { items: [{ id, fullName: 'سارة المثال', specialties: ['أطفال'], hasVideo: true }] } }
        : { body: { items: [] } },
    );
    render(await SearchPage({ searchParams: Promise.resolve({ q: 'سارة المثال' }) }));
    expect(screen.getByRole('link', { name: /د\. سارة المثال/ })).toBeInTheDocument();
    expect(screen.getByText('فيه فيديو')).toBeInTheDocument();
  });
});

it('the editor adds, hides, moves and removes a video through the paths it is given', async () => {
  const rows = [
    { ...video, position: 0, isVisible: true },
    { ...video, id: '22222222-2222-4222-8222-222222222222', videoId: 'aaaaaaaaaaa', titleAr: null, position: 1, isVisible: true },
  ];
  const { calls } = mockFetch((url, init) => {
    if (url.endsWith('/videos') && (!init?.method || init.method === 'GET')) return { body: { enabled: true, max: 6, items: rows } };
    if (url.endsWith('/videos') && init?.method === 'POST') return { status: 201, body: { item: rows[0] } };
    return { body: { ok: true } };
  });
  const call = async (path: string, method?: string, body?: unknown) => {
    const response = await fetch(path, { method, body: body ? JSON.stringify(body) : undefined });
    return { ok: response.ok, data: await response.json() };
  };
  render(<DoctorVideosPanel path="/manage/doctors/doctor-1/videos" call={call} />);
  fireEvent.click(screen.getByRole('button', { name: 'فيديوهات الطبيب' }));
  await screen.findByLabelText('لينك الفيديو من يوتيوب');
  // Every write disables the row until it answers, so the test waits for the panel to be idle before the next press.
  const idle = (name: string) => waitFor(() => expect(screen.getAllByRole('button', { name })[0]).toBeEnabled(), { timeout: 2000 });

  fireEvent.change(screen.getByLabelText('لينك الفيديو من يوتيوب'), { target: { value: 'https://youtu.be/dQw4w9WgXcQ' } });
  fireEvent.click(screen.getByRole('button', { name: 'إضافة فيديو' }));
  await screen.findByText('اتضاف الفيديو.');

  await idle('حذف');
  fireEvent.click(screen.getAllByRole('button', { name: 'حذف' })[0]);
  // The second press is the confirmation, and it appears on the next render of the row.
  fireEvent.click(await screen.findByRole('button', { name: 'تأكيد الحذف' }));
  await screen.findByText('اتحذف الفيديو.');

  await idle('إخفاء عن المرضى');
  fireEvent.click(screen.getAllByRole('button', { name: 'إخفاء عن المرضى' })[0]);
  await screen.findByText('الفيديو بقى مخفي عن المرضى.');

  await idle('حرّك الفيديو 1 لتحت');
  fireEvent.click(screen.getByRole('button', { name: 'حرّك الفيديو 1 لتحت' }));
  await screen.findByText('اتحفظ الترتيب.');

  const writes = calls.filter((call) => call.init?.method);
  expect(writes.some((call) => call.init?.method === 'POST')).toBe(true);
  expect(writes.some((call) => call.init?.method === 'PATCH')).toBe(true);
  const order = writes.find((call) => String(call.init?.method) === 'PUT');
  expect(String(order?.init?.body)).toContain('"ids"');
  expect(writes.some((call) => call.init?.method === 'DELETE')).toBe(true);
});
