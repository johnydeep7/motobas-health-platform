import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DiagnosisTagsTab } from '../../app/admin/manage/tabs/DiagnosisTagsTab';
import { mockFetch } from '../helpers/fetch';

const tag = (over: Record<string, unknown> = {}) => ({
  id: 't1',
  nameAr: 'التهاب حلق',
  sortOrder: 10,
  isActive: true,
  _count: { visitNotes: 4 },
  ...over,
});

describe('the diagnosis tags in the control panel', () => {
  it('lists every tag with the visits that carry it, hidden ones included', async () => {
    mockFetch((url) =>
      url.includes('/manage/diagnosis-tags')
        ? { body: [tag(), tag({ id: 't2', nameAr: 'حساسية', isActive: false, _count: { visitNotes: 0 } })] }
        : undefined,
    );
    render(<DiagnosisTagsTab setMsg={() => {}} />);
    expect(await screen.findByText('التهاب حلق')).toBeInTheDocument();
    expect(screen.getByText('4 زيارة')).toBeInTheDocument();
    expect(screen.getByText('حساسية')).toBeInTheDocument();
    // A hidden tag stays in the list: hiding one is a decision the owner has to be able to see and undo.
    expect(screen.getByText('مخفي')).toBeInTheDocument();
  });

  it('adds a tag and reloads the list', async () => {
    let list = [tag()];
    const { calls } = mockFetch((url, init) => {
      if (url.endsWith('/manage/diagnosis-tags') && (init?.method ?? 'GET') === 'GET') return { body: list };
      if (url.endsWith('/manage/diagnosis-tags') && init?.method === 'POST') {
        list = [...list, tag({ id: 't9', nameAr: 'سكر', _count: { visitNotes: 0 } })];
        return { status: 201, body: {} };
      }
      return undefined;
    });
    render(<DiagnosisTagsTab setMsg={() => {}} />);
    fireEvent.change(await screen.findByLabelText('اسم الوسم'), { target: { value: 'سكر' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة' }));
    await waitFor(() => expect(calls.some((c) => c.init?.method === 'POST')).toBe(true));
    expect(await screen.findByText('سكر')).toBeInTheDocument();
  });

  it('hides a tag instead of deleting it, so the visits that carry it keep counting', async () => {
    const { calls } = mockFetch((url, init) => {
      if (url.includes('/manage/diagnosis-tags') && (init?.method ?? 'GET') === 'GET') return { body: [tag()] };
      if (init?.method === 'PATCH') return { body: { ...tag(), isActive: false } };
      return undefined;
    });
    render(<DiagnosisTagsTab setMsg={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'إخفاء' }));
    await waitFor(() => expect(calls.some((c) => c.init?.method === 'PATCH')).toBe(true));
    const patch = calls.find((c) => c.init?.method === 'PATCH');
    expect(JSON.parse(String(patch?.init?.body))).toMatchObject({ isActive: false });
  });

  it('sends the whole list in its new order when a tag moves', async () => {
    const { calls } = mockFetch((url, init) => {
      if (url.includes('/manage/diagnosis-tags') && (init?.method ?? 'GET') === 'GET')
        return { body: [tag(), tag({ id: 't2', nameAr: 'حساسية' })] };
      return undefined;
    });
    render(<DiagnosisTagsTab setMsg={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'تنزيل التهاب حلق' }));
    await waitFor(() => expect(calls.some((c) => String(c.url).includes('/manage/diagnosis-tags/reorder'))).toBe(true));
    const reorder = calls.find((c) => String(c.url).includes('/reorder'));
    expect(JSON.parse(String(reorder?.init?.body))).toEqual({ ids: ['t2', 't1'] });
  });
});
