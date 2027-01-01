import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ManagePage from '../../app/admin/manage/page';
import { adminPanelFetch } from '../helpers/admin-panel';
import { inVisiblePanel } from '../helpers/admin-tab';

/**
 * تخصص المنشأة: بيتفضّى كـ`null`، وبيتبعت كده للـAPI.
 *
 * The section is what the place is filed under in the directory, and a facility can be one without it: the column is
 * nullable, so an emptied box is a real value the API has to receive as `null`. Sent as an empty string it would be
 * refused by the minimum length on the field, and the section would stay as it was while the screen said it saved.
 */

type Reply = { status?: number; body?: unknown };

const org = {
  id: 'o1',
  name: 'عيادة النور',
  type: 'CLINIC',
  specialtyAr: 'أطفال',
  verificationStatus: 'VERIFIED',
  paymentDestination: 'CLINIC',
  paymentAccount: null,
  branches: [],
  _count: { memberships: 1 },
};

const panel = (rows: Parameters<typeof adminPanelFetch>[0], overrides?: (url: string, init?: RequestInit) => Reply | undefined) =>
  adminPanelFetch(rows, overrides);

const editField = (label: string, current: string) =>
  (inVisiblePanel().getAllByLabelText(label) as HTMLInputElement[]).filter((i) => i.value === current).at(-1) as HTMLInputElement;

async function openTab(name: string) {
  render(<ManagePage />);
  await screen.findByText('المنشآت (1)');
  fireEvent.click(screen.getByRole('link', { name }));
}

const bodySentTo = (calls: { url: string; init?: RequestInit }[], path: string) =>
  JSON.parse(String(calls.find((c) => c.url.endsWith(path))?.init?.body ?? '{}'));

describe('admin panel: emptying a facility section', () => {
  it('sends null so the section is really gone', async () => {
    const api = panel({ organizations: [org] }, (url, init) =>
      init?.method === 'PATCH' && url.endsWith('/manage/organizations/o1') ? { body: {} } : undefined,
    );
    await openTab('المنشآت والفروع');

    fireEvent.click((await inVisiblePanel().findAllByText('تعديل'))[0]);
    fireEvent.change(editField('التخصص (القسم في الدليل)', 'أطفال'), { target: { value: '' } });
    fireEvent.click(inVisiblePanel().getByRole('button', { name: 'حفظ' }));

    await waitFor(() => expect(api.calls.some((c) => c.url.endsWith('/manage/organizations/o1'))).toBe(true));
    expect(bodySentTo(api.calls, '/manage/organizations/o1')).toEqual({ specialtyAr: null });
  });
});
