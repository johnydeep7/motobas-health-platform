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
    const section = (await inVisiblePanel().findByLabelText('التخصص (القسم في الدليل)')) as HTMLInputElement;
    fireEvent.change(section, { target: { value: '' } });
    // If the box did not take the empty value, the save below has nothing to send and the test would blame the wrong
    // thing. Say so here, where the reason is visible.
    // A tick between editing and saving: the box's own state is what the save reads, and a click in the same tick can
    // still see the value from before the edit. A person does not type and click in one frame either.
    await waitFor(() => expect(section).toHaveValue(''));
    // Look the box up again at the moment of the click: the panel reads its list twice on open, and a node held from
    // before that read can be the one the panel replaced, whose clicks go nowhere.
    const live = inVisiblePanel().getByLabelText('التخصص (القسم في الدليل)') as HTMLInputElement;
    const dbgBox = live.closest('label')?.parentElement as HTMLElement;
    const dbgBefore = api.calls.length;
    // eslint-disable-next-line no-console
    console.log('DBG_BOX', dbgBox ? dbgBox.outerHTML.slice(0, 900) : 'NO BOX');
    saveBoxOf(live);
    await new Promise((r) => setTimeout(r, 300));
    // eslint-disable-next-line no-console
    console.log('DBG_CALLS', api.calls.length - dbgBefore, JSON.stringify(api.calls.map((c) => c.url)).slice(0, 400));
    // eslint-disable-next-line no-console
    console.log('DBG_AFTER', dbgBox ? dbgBox.outerHTML.slice(0, 400) : 'NO BOX');

    // The tab's own answer that the save landed: waiting for it is waiting for the outcome, not for a timer. Polling
    // the recorded calls alone passed on one machine and failed on the next, because a second is not a promise.
    expect(await screen.findByText('اتحفظ التعديل.', undefined, { timeout: 3000 })).toBeInTheDocument();
    expect(bodySentTo(api.calls, '/manage/organizations/o1')).toEqual({ specialtyAr: null });
  });
});
