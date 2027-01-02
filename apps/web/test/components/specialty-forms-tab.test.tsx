import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SpecialtyFormsTab } from '../../app/admin/manage/tabs/SpecialtyFormsTab';
import { mockFetch } from '../helpers/fetch';

/**
 * «نماذج التخصصات» in the control panel: the owner's own screen for the visit form of every specialty. What matters
 * here is that nothing is fixed in code — a specialty with no form can start from a template or empty, and a form he
 * already has can be opened, edited, hidden and deleted without a deploy.
 */
const children = {
  specialtyId: 'sp-children',
  nameAr: 'أطفال',
  key: 'children',
  isActive: true,
  templateKey: 'children',
  form: null,
};

const dental = {
  specialtyId: 'sp-dental',
  nameAr: 'أسنان',
  key: 'dental',
  isActive: true,
  templateKey: 'dental',
  form: {
    id: 'form-dental',
    specialtyId: 'sp-dental',
    isEnabled: false,
    sections: [
      {
        id: 'sec-1',
        titleAr: 'فحص الفم',
        isActive: true,
        sectionKey: 's1',
        isRepeatable: false,
        fields: [
          {
            id: 'fld-1',
            fieldKey: 'f1',
            labelAr: 'خريطة الأسنان',
            type: 'TOOTH_MAP' as const,
            unitAr: null,
            options: ['سليم', 'تسوس'],
            helpAr: null,
            isRequired: false,
            isActive: true,
          },
        ],
      },
    ],
  },
};

const list = (items: unknown[], masterOn = false) => ({
  body: { masterOn, items, templates: [{ key: 'children', nameAr: 'أطفال', sections: 2, fields: 8 }] },
});

describe('the specialty forms section of the control panel', () => {
  it('says the master switch is closed, and lists every specialty with its own state', async () => {
    mockFetch((url) => (url.includes('/manage/specialty-forms') ? list([children, dental]) : undefined));
    render(<SpecialtyFormsTab setMsg={() => {}} />);
    expect(await screen.findByText('أطفال')).toBeInTheDocument();
    expect(screen.getByText('أسنان')).toBeInTheDocument();
    expect(screen.getByText('مفيش نموذج')).toBeInTheDocument();
    expect(screen.getByText('النموذج مقفول')).toBeInTheDocument();
    // The master switch is not this screen's to flip: it says plainly where it lives and what it means.
    expect(screen.getByText(/المفتاح الرئيسي: مقفول/)).toBeInTheDocument();
  });

  it('starts a specialty off from its ready template, switched off', async () => {
    const { calls } = mockFetch((url, init) => {
      if (url.endsWith('/manage/specialty-forms') && (init?.method ?? 'GET') === 'GET') return list([children]);
      if (url.includes('/manage/specialty-forms/from-template')) return { status: 201, body: {} };
      return undefined;
    });
    render(<SpecialtyFormsTab setMsg={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'ابدأ من قالب جاهز' }));
    await waitFor(() => expect(calls.some((c) => c.url.includes('/from-template'))).toBe(true));
    const post = calls.find((c) => c.url.includes('/from-template'));
    expect(JSON.parse(String(post?.init?.body))).toEqual({ specialtyId: 'sp-children', templateKey: 'children' });
  });

  it('opens and closes one specialty without touching the others', async () => {
    const { calls } = mockFetch((url, init) => {
      if (url.endsWith('/manage/specialty-forms') && (init?.method ?? 'GET') === 'GET') return list([dental]);
      if (init?.method === 'PATCH') return { body: { id: 'form-dental', isEnabled: true } };
      return undefined;
    });
    render(<SpecialtyFormsTab setMsg={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'افتح النموذج' }));
    await waitFor(() => expect(calls.some((c) => c.init?.method === 'PATCH')).toBe(true));
    const patch = calls.find((c) => c.init?.method === 'PATCH');
    expect(patch?.url).toContain('/manage/specialty-forms/form-dental');
    expect(JSON.parse(String(patch?.init?.body))).toEqual({ isEnabled: true });
  });

  it('shows the sections and fields of an open form, and adds a new field to a section', async () => {
    const { calls } = mockFetch((url, init) => {
      if (url.endsWith('/manage/specialty-forms') && (init?.method ?? 'GET') === 'GET') return list([dental]);
      if (url.includes('/fields') && init?.method === 'POST') return { status: 201, body: {} };
      return undefined;
    });
    render(<SpecialtyFormsTab setMsg={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'عدّل الحقول' }));
    expect(await screen.findByText('فحص الفم')).toBeInTheDocument();
    expect(screen.getByText(/خريطة الأسنان/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'ضيف حقل في «فحص الفم»' }));
    fireEvent.change(screen.getByLabelText('اسم الحقل'), { target: { value: 'نظافة الفم' } });
    fireEvent.click(screen.getByRole('button', { name: 'ضيف الحقل' }));
    await waitFor(() => expect(calls.some((c) => c.url.includes('/sections/sec-1/fields') && c.init?.method === 'POST')).toBe(true));
    const post = calls.find((c) => c.url.includes('/sections/sec-1/fields') && c.init?.method === 'POST');
    expect(JSON.parse(String(post?.init?.body))).toMatchObject({ labelAr: 'نظافة الفم', type: 'TEXT' });
  });

  it('never offers a form for a place type, because the API only sends doctor specialties', async () => {
    mockFetch((url) => (url.includes('/manage/specialty-forms') ? list([children]) : undefined));
    render(<SpecialtyFormsTab setMsg={() => {}} />);
    await screen.findByText('أطفال');
    expect(screen.queryByText('صيدليات')).not.toBeInTheDocument();
    expect(screen.queryByText('معامل التحاليل')).not.toBeInTheDocument();
  });
});
