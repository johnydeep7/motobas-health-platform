import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import DoctorPage from '../../app/doctor/[id]/page';
import SearchPage from '../../app/search/page';
import { DoctorProfileEditor } from '../../app/admin/manage/tabs/DoctorProfileEditor';
import type { Doctor } from '../../app/admin/manage/types';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
const id = '9b58a780-d1cb-4f35-9bad-2d0f84a3820f';
const summary = { id, fullName: 'سارة المثال', specialties: ['أطفال'] };

describe('the website doctor profile', () => {
  it('renders the public fields, portrait and branch link in the same origin', async () => {
    mockFetch((url) =>
      url.endsWith(`/directory/doctors/${id}`)
        ? {
            body: {
              ...summary,
              publicBio: 'متابعة الأطفال والنمو',
              yearsExperience: 12,
              photoPath: `/api/v1/directory/doctors/${id}/portrait?v=1`,
              credentials: [{ kind: 'LICENSE', title: 'ترخيص مزاولة المهنة', issuer: 'الجهة المصدرة', year: 2020 }],
              sections: [{ heading: 'اللغات', body: 'العربية' }],
              branches: [{ id: 'branch', name: 'الفرع الرئيسي', organizationName: 'العيادة', villageName: 'مطوبس' }],
            },
          }
        : undefined,
    );
    render(await DoctorPage({ params: Promise.resolve({ id }) }));
    expect(screen.getByRole('heading', { level: 1, name: 'د. سارة المثال' })).toBeInTheDocument();
    expect(screen.getByText('متابعة الأطفال والنمو')).toBeInTheDocument();
    expect(screen.getByText('سنوات الخبرة: ١٢')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'صورة د. سارة المثال' })).toHaveAttribute('src', expect.stringMatching(/^\/api\/v1\//));
    expect(screen.getByText('ترخيص مزاولة المهنة')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'اللغات' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'عرض الخدمات في الفرع الرئيسي' })).toHaveAttribute('href', '/clinic/branch#services');
  });

  it('links a matching doctor even when no bookable service or directory place matched', async () => {
    mockFetch((url) => (url.includes('/directory/doctors?') ? { body: { items: [summary] } } : { body: { items: [] } }));
    render(await SearchPage({ searchParams: Promise.resolve({ q: 'سارة المثال' }) }));
    expect(screen.getByRole('link', { name: 'د. سارة المثال · أطفال' })).toHaveAttribute('href', `/doctor/${id}`);
    expect(screen.queryByText('لا توجد نتائج لهذا البحث')).not.toBeInTheDocument();
  });
});

it('admin can add, edit, move, hide and remove custom sections, then save their order', async () => {
  const initial = {
    published: false,
    verification: 'VERIFIED',
    publicBio: '',
    yearsExperience: null,
    specialtyIds: [],
    photoVersion: null,
    credentials: [],
    sections: [],
  };
  const { calls } = mockFetch((url, init) => {
    if (!url.endsWith('/public-profile')) return undefined;
    return { body: init?.method === 'PATCH' ? { ...initial, ...JSON.parse(String(init.body)) } : initial };
  });
  render(<DoctorProfileEditor doctor={{ id, verification: 'VERIFIED' } as Doctor} specialties={[]} onSaved={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: 'إدارة صفحة الطبيب' }));
  const add = await screen.findByRole('button', { name: 'إضافة قسم' });
  for (let i = 0; i < 3; i++) fireEvent.click(add);
  const sections = screen.getAllByRole('group', { name: /^القسم [123]$/ });
  for (let i = 0; i < sections.length; i++) {
    fireEvent.change(within(sections[i]).getByLabelText('عنوان القسم'), { target: { value: `عنوان ${i + 1}` } });
    fireEvent.change(within(sections[i]).getByLabelText('محتوى القسم'), { target: { value: `محتوى ${i + 1}` } });
  }
  fireEvent.click(within(sections[2]).getByRole('checkbox', { name: 'إظهار للمرضى' }));
  fireEvent.click(screen.getByRole('button', { name: 'حذف القسم 2' }));
  fireEvent.click(screen.getByRole('button', { name: 'حرّك القسم 2 لفوق' }));
  fireEvent.click(screen.getByRole('checkbox', { name: 'نشر صفحة الطبيب للمرضى بعد الحفظ' }));
  expect(screen.queryByRole('link', { name: 'فتح الصفحة المنشورة' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'حفظ صفحة الطبيب' }));
  expect(await screen.findByRole('link', { name: 'فتح الصفحة المنشورة' })).toHaveAttribute('href', `/doctor/${id}`);
  const save = calls.find((c) => c.init?.method === 'PATCH');
  expect(JSON.parse(String(save?.init?.body)).sections).toEqual([
    { heading: 'عنوان 3', body: 'محتوى 3', isVisible: false },
    { heading: 'عنوان 1', body: 'محتوى 1', isVisible: true },
  ]);
});
