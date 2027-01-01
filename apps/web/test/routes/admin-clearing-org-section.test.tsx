import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ManagePage from '../../app/admin/manage/page';
import { adminPanelFetch } from '../helpers/admin-panel';
import { inVisiblePanel } from '../helpers/admin-tab';

type Reply = { status?: number; body?: unknown };

const org = {
  id: 'o1',
  name: 'عيادة النور',
  type: 'CLINIC',
  verificationStatus: 'VERIFIED',
  paymentDestination: 'CLINIC',
  paymentAccount: null,
  branches: [],
  _count: { memberships: 1 },
};

const panel = (rows: Parameters<typeof adminPanelFetch>[0], overrides?: (url: string, init?: RequestInit) => Reply | undefined) =>
  adminPanelFetch(rows, overrides);

/** The save button that belongs to this field: the tab has other save buttons, so the click is scoped to its own box. */
const saveBoxOf = (input: HTMLInputElement) => {
  const box = input.closest('label')?.parentElement as HTMLElement;
  fireEvent.click(within(box).getByRole('button', { name: 'حفظ' }));
};

/** The JSON body the panel sent to a path, so a test can say exactly what the API received. */
const bodySentTo = (calls: { url: string; init?: RequestInit }[], path: string) =>
  JSON.parse(String(calls.find((c) => c.url.endsWith(path))?.init?.body ?? '{}'));

describe('admin panel: emptying a facility section', () => {
  it('sends null so the section is really gone', async () => {
    const api = panel({ organizations: [org] }, (url, init) =>
      init?.method === 'PATCH' && url.endsWith('/manage/organizations/o1') ? { body: {} } : undefined,
    );
    // The facilities section is the one the panel opens on: clicking its link would tear it down and build it again.
    render(<ManagePage />);
    await screen.findByText('المنشآت (1)');

    fireEvent.click((await inVisiblePanel().findAllByText('تعديل'))[0]);
    await inVisiblePanel().findByLabelText('التخصص (القسم في الدليل)');

    // The panel reads its own rows again after the box opens and rebuilds the card, so a box held from before that
    // read is a node the page has replaced: its change never reaches React and its save button clicks into nothing.
    // Waiting for the API call, and asking again from the live page each time, is the same thing a person does when
    // they find the screen moved under them — and it still fails if the panel never sends anything.
    await waitFor(
      () => {
        const section = inVisiblePanel().getByLabelText('التخصص (القسم في الدليل)') as HTMLInputElement;
        fireEvent.change(section, { target: { value: '' } });
        saveBoxOf(section);
        expect(api.calls.some((c) => c.url.endsWith('/manage/organizations/o1'))).toBe(true);
      },
      { timeout: 3000 },
    );

    expect(bodySentTo(api.calls, '/manage/organizations/o1')).toEqual({ specialtyAr: null });
  });
});
