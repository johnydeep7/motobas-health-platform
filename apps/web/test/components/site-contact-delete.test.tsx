import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import SiteContactSettingsPanel from '../../app/_components/SiteContactSettingsPanel';

/**
 * Removing a channel or a text line from «التواصل والناف بار».
 *
 * On 22 December 2026 both lists carried a bare «امسح», one under the other. The owner asked for a test line to be
 * removed, pressed the first «امسح» he met, and the site's only email channel went instead — the address visitors write
 * to. The button now names what it removes and the removal waits for a confirmation that names the row.
 */
const CONTACT = {
  channels: [{ id: 'email', type: 'email', label: 'البريد الإلكتروني', value: 'mail@example.test', enabled: true }],
  extraLines: [{ label: 'مواعيد الرد', value: 'من ٩ إلى ٥' }],
  devices: 0,
};

const call = async (_path: string, method?: string) => (method === 'PATCH'
  ? { ok: true, status: 200, data: {} }
  : { ok: true, status: 200, data: CONTACT });

/** A channel nobody named: the confirmation still has to say which row is about to go. */
const unnamed = {
  channels: [{ id: 'wa', type: 'whatsapp', label: '', value: '', enabled: true }],
  extraLines: [],
  devices: 0,
};
const callUnnamed = async (_path: string, method?: string) => (method === 'PATCH'
  ? { ok: true, status: 200, data: {} }
  : { ok: true, status: 200, data: unnamed });

describe('deleting from the contact settings', () => {
  it('names each delete button after what it removes', async () => {
    render(<SiteContactSettingsPanel call={call} />);

    expect(await screen.findByRole('button', { name: 'امسح القناة 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'امسح السطر 1' })).toBeInTheDocument();
    // The old shared label is gone, so the two can no longer be confused.
    expect(screen.queryAllByRole('button', { name: 'امسح' })).toHaveLength(0);
  });

  it('asks first, names the row, and removes nothing until the answer is yes', async () => {
    render(<SiteContactSettingsPanel call={call} />);

    fireEvent.click(await screen.findByRole('button', { name: 'امسح القناة 1' }));

    // The question names the channel and the places it disappears from. Scoped to the dialog: the panel above it
    // says «صفحة التواصل» too, so a page-wide query would match two elements and prove nothing.
    expect(await screen.findByText('تحذف القناة دي؟')).toBeInTheDocument();
    const dialog = screen.getByRole('alertdialog');
    expect(within(dialog).getByText(/البريد الإلكتروني/)).toBeInTheDocument();
    expect(within(dialog).getByText(/صفحة التواصل/)).toBeInTheDocument();

    // Backing out leaves the channel where it was.
    fireEvent.click(screen.getByRole('button', { name: 'سيبها' }));
    await waitFor(() => expect(screen.queryByText('تحذف القناة دي؟')).not.toBeInTheDocument());
    expect(screen.getByLabelText('اسم القناة 1')).toHaveValue('البريد الإلكتروني');
  });

  it('removes the line, not the channel, when the line button is the one pressed', async () => {
    render(<SiteContactSettingsPanel call={call} />);

    fireEvent.click(await screen.findByRole('button', { name: 'امسح السطر 1' }));
    expect(await screen.findByText('تحذف السطر ده؟')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'امسح' }));

    await waitFor(() => expect(screen.queryByLabelText('اسم السطر 1')).not.toBeInTheDocument());
    // The email channel is untouched: that was the whole point.
    expect(screen.getByLabelText('اسم القناة 1')).toHaveValue('البريد الإلكتروني');
  });

  it('removes the channel when that is the answer, and leaves the text line alone', async () => {
    render(<SiteContactSettingsPanel call={call} />);

    fireEvent.click(await screen.findByRole('button', { name: 'امسح القناة 1' }));
    expect(await screen.findByText('تحذف القناة دي؟')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'امسح' }));

    await waitFor(() => expect(screen.queryByLabelText('اسم القناة 1')).not.toBeInTheDocument());
    expect(screen.getByLabelText('اسم السطر 1')).toHaveValue('مواعيد الرد');
  });

  it('names a row that has no name, so the question is never empty', async () => {
    render(<SiteContactSettingsPanel call={callUnnamed} />);

    fireEvent.click(await screen.findByRole('button', { name: 'امسح القناة 1' }));
    expect(await screen.findByText(/قناة بدون اسم/)).toBeInTheDocument();
  });
});
