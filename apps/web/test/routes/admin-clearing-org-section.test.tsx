import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import ManagePage from '../../app/admin/manage/page';
import { adminPanelFetch } from '../helpers/admin-panel';
import { inVisiblePanel } from '../helpers/admin-tab';

type Reply = { status?: number; body?: unknown };

/**
 * A facility that HAS a section filled in: emptying a box only means «امسح القيمة» when there is a value in it.
 * A row with no section answers «مفيش تغيير.» and sends nothing, which is the other test in this file.
 */
const org = {
  id: 'o1',
  name: 'عيادة النور',
  type: 'CLINIC',
  specialtyAr: 'باطنة',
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
  return box;
};

/** The JSON body the panel sent to a path, so a test can say exactly what the API received. */
const bodySentTo = (calls: { url: string; init?: RequestInit }[], path: string) =>
  JSON.parse(String(calls.find((c) => c.url.endsWith(path))?.init?.body ?? '{}'));

/** The section box, opened. The panel finishes reading its own rows after the box opens and rebuilds the card, so the
 *  box is looked up and used in one go: emptying a box the panel has already replaced changes a value nothing listens to. */
const openSectionBox = async () => {
  render(<ManagePage />);
  await screen.findByText('المنشآت (1)');
  fireEvent.click((await inVisiblePanel().findAllByText('تعديل'))[0]);
  await inVisiblePanel().findByLabelText('التخصص (القسم في الدليل)');
  return inVisiblePanel().getByLabelText('التخصص (القسم في الدليل)') as HTMLInputElement;
};

describe('admin panel: emptying a facility section', () => {
  it('sends null so the section is really gone', async () => {
    const api = panel({ organizations: [org] }, (url, init) =>
      init?.method === 'PATCH' && url.endsWith('/manage/organizations/o1') ? { body: {} } : undefined,
    );
    const section = await openSectionBox();
    expect(section.value).toBe('باطنة');
    fireEvent.change(section, { target: { value: '' } });
    saveBoxOf(section);

    expect(await screen.findByText('اتحفظ التعديل.', undefined, { timeout: 3000 })).toBeInTheDocument();
    expect(bodySentTo(api.calls, '/manage/organizations/o1')).toEqual({ specialtyAr: null });
  });

  it('sends nothing when the box is emptied but was already empty', async () => {
    // The row that made this test necessary: an empty box on a row with no section is not a change, and the panel
    // said so while the test waited for a save that was never going to happen.
    const api = panel({ organizations: [{ ...org, specialtyAr: null }] });
    const section = await openSectionBox();
    expect(section.value).toBe('');
    fireEvent.change(section, { target: { value: '' } });
    const box = saveBoxOf(section);

    expect(await within(box).findByText('مفيش تغيير.')).toBeInTheDocument();
    expect(api.calls.some((c) => c.init?.method === 'PATCH')).toBe(false);
  });
});
