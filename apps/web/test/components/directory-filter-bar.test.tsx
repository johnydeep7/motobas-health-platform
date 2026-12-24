import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import DirectoryFilterBar from '../../app/_components/DirectoryFilterBar';
import { NO_FILTER } from '../../app/_lib/directory-filter';
import type { FilterOption, FilterValue, Suggestion } from '../../app/_lib/directory-filter';

// «فلترة الأماكن»: the search box with what it suggests as the visitor types, «مفتوح الآن», and one picker each for the
// place type, the speciality, the village and the day. The bar draws the controls and nothing else - the page decides
// what happens when one is picked - so a test reads what the bar asked the page to change.

const option = (value: string, label: string, count: number): FilterOption => ({ value, label, count });

const KINDS = [option('CLINIC', 'عيادات', 12), option('PHARMACY', 'صيدليات', 8)];
const SPECIALTIES = [option('أسنان', 'أسنان', 5), option('أطفال', 'أطفال', 3)];
const VILLAGES = [option('مطوبس', 'مطوبس', 20), option('الروضة', 'الروضة', 4)];
const DAYS = [option('2026-12-25', 'الخميس، ٢٥', 6), option('2026-12-26', 'الجمعة، ٢٦', 2)];

const SUGGESTIONS: Suggestion[] = [
  { patch: { village: 'الروضة' }, label: 'الروضة', hint: 'قرية' },
  { patch: {}, label: 'صيدلية الشفا', hint: 'مكان', href: '/directory/place/p1' },
];

function renderBar(over: Partial<Parameters<typeof DirectoryFilterBar>[0]> = {}) {
  const onChange = vi.fn();
  const onReset = vi.fn();
  const props = {
    value: NO_FILTER as FilterValue,
    onChange,
    onReset,
    kinds: KINDS,
    specialties: SPECIALTIES,
    villages: VILLAGES,
    openCount: 7,
    shown: 20,
    total: 24,
    ...over,
  };
  const view = render(<DirectoryFilterBar {...props} />);
  return { ...view, onChange, onReset };
}

describe('«فلترة الأماكن» - the controls', () => {
  it('draws the search box, the open-now switch with its count, and a picker per dimension', () => {
    renderBar();

    expect(screen.getByLabelText('ابحث في الأماكن')).toHaveValue('');
    expect(screen.getByRole('button', { name: /مفتوح الآن/ })).toHaveTextContent('مفتوح الآن٧');
    expect(screen.getByLabelText('النوع')).toHaveValue('');
    expect(screen.getByLabelText('التخصص')).toHaveValue('');
    expect(screen.getByLabelText('القرية')).toHaveValue('');
    // Every number in the panel is Arabic-Indic, like the count above the list.
    expect(screen.getByRole('option', { name: 'كل الأنواع (٢٠)' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'صيدليات (٨)' })).toBeInTheDocument();
  });

  it('offers no open-now switch when nobody published hours', () => {
    renderBar({ openCount: 0 });
    expect(screen.queryByRole('button', { name: /مفتوح الآن/ })).not.toBeInTheDocument();
  });

  it('draws no picker for a dimension that holds nothing to choose between', () => {
    renderBar({ kinds: [option('CLINIC', 'عيادات', 12)] });
    expect(screen.queryByLabelText('النوع')).not.toBeInTheDocument();
    expect(screen.getByLabelText('القرية')).toBeInTheDocument();
  });

  it('drops the speciality and the type pickers when the index above already picks them', () => {
    renderBar({ hideKind: true, hideSpecialty: true });
    expect(screen.queryByLabelText('النوع')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('التخصص')).not.toBeInTheDocument();
    expect(screen.getByLabelText('القرية')).toBeInTheDocument();
  });

  it('draws the day picker only when the directory really holds days, and names them the visitor’s way', () => {
    const { unmount } = renderBar();
    expect(screen.queryByLabelText('اليوم')).not.toBeInTheDocument();
    unmount();

    renderBar({ days: DAYS, dayLabel: (day) => (day === '2026-12-25' ? 'النهاردة' : 'بكرة') });
    const day = screen.getByLabelText('اليوم');
    expect(within(day).getByRole('option', { name: 'النهاردة (٦)' })).toBeInTheDocument();
    expect(within(day).getByRole('option', { name: 'بكرة (٢)' })).toBeInTheDocument();
  });

  it('tells the page which filter was picked, and which way the switch went', () => {
    const { onChange } = renderBar();

    fireEvent.change(screen.getByLabelText('القرية'), { target: { value: 'الروضة' } });
    expect(onChange).toHaveBeenCalledWith({ village: 'الروضة' });

    fireEvent.click(screen.getByRole('button', { name: /مفتوح الآن/ }));
    expect(onChange).toHaveBeenCalledWith({ openOnly: true });
  });

  it('presses the open-now switch when the filter is already on', () => {
    renderBar({ value: { ...NO_FILTER, openOnly: true } });
    expect(screen.getByRole('button', { name: /مفتوح الآن/ })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('«فلترة الأماكن» - the search box', () => {
  it('offers what the page suggests as the visitor types, and says the list is open', () => {
    const { onChange } = renderBar({ suggestions: () => SUGGESTIONS });

    fireEvent.change(screen.getByLabelText('ابحث في الأماكن'), { target: { value: 'الرو' } });

    expect(onChange).toHaveBeenCalledWith({ q: 'الرو' });
    expect(screen.getByRole('listbox', { name: 'اقتراحات البحث' })).toBeInTheDocument();
    expect(screen.getByLabelText('ابحث في الأماكن')).toHaveAttribute('aria-expanded', 'true');
    // A place suggestion is a real link, so a tap opens the place.
    expect(screen.getByRole('link', { name: /صيدلية الشفا/ })).toHaveAttribute('href', '/directory/place/p1');
  });

  it('applies a filter suggestion and closes the list', () => {
    const { onChange } = renderBar({ suggestions: () => SUGGESTIONS });
    fireEvent.change(screen.getByLabelText('ابحث في الأماكن'), { target: { value: 'الرو' } });

    fireEvent.click(screen.getByRole('button', { name: /الروضة/ }));

    expect(onChange).toHaveBeenCalledWith({ village: 'الروضة' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('moves through the suggestions with the arrow keys, and picks with Enter', () => {
    const { onChange } = renderBar({ suggestions: () => SUGGESTIONS });
    const box = screen.getByLabelText('ابحث في الأماكن');
    fireEvent.change(box, { target: { value: 'الرو' } });

    fireEvent.keyDown(box, { key: 'ArrowDown' });
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true');
    expect(box).toHaveAttribute('aria-activedescendant', 'dir-suggest-0');

    fireEvent.keyDown(box, { key: 'ArrowDown' });
    expect(screen.getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true');
    // Wrapping: one more step lands back on the first row.
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true');
    // And back up from the first row lands on the last.
    fireEvent.keyDown(box, { key: 'ArrowUp' });
    expect(screen.getAllByRole('option')[1]).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(box, { key: 'ArrowUp' });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith({ village: 'الروضة' });
  });

  it('closes the list with Escape and clears it with «مسح»', () => {
    // The bar is controlled: the page holds the word, so the box shows it before anything is typed.
    const { onChange } = renderBar({ value: { ...NO_FILTER, q: 'الرو' }, suggestions: () => SUGGESTIONS });
    const box = screen.getByLabelText('ابحث في الأماكن');
    fireEvent.focus(box);
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    fireEvent.keyDown(box, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'مسح' }));
    expect(onChange).toHaveBeenCalledWith({ q: '' });
  });

  it('closes the list when the visitor clicks away or scrolls on', async () => {
    const { unmount } = renderBar({ suggestions: () => SUGGESTIONS });
    fireEvent.change(screen.getByLabelText('ابحث في الأماكن'), { target: { value: 'الرو' } });
    fireEvent.mouseDown(document.body);
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
    unmount();

    renderBar({ suggestions: () => SUGGESTIONS });
    fireEvent.change(screen.getByLabelText('ابحث في الأماكن'), { target: { value: 'الرو' } });
    fireEvent.scroll(window);
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
  });

  it('draws no list while the box is untouched, even if the page has suggestions ready', () => {
    renderBar({ suggestions: () => SUGGESTIONS });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByLabelText('ابحث في الأماكن')).toHaveAttribute('aria-expanded', 'false');
  });
});

describe('«فلترة الأماكن» - the way back', () => {
  it('says how much of the directory is showing, and offers to clear it, only once a filter is on', () => {
    const { unmount } = renderBar();
    expect(screen.queryByText(/يظهر/)).not.toBeInTheDocument();
    unmount();

    const { onReset } = renderBar({ value: { ...NO_FILTER, village: 'الروضة' }, shown: 4, total: 24 });
    expect(screen.getByText('يظهر ٤ من ٢٤ مكانًا')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'مسح الفلاتر' }));
    expect(onReset).toHaveBeenCalled();
  });

  it('counts a typed word as a filter, so the way back appears for a search too', () => {
    renderBar({ value: { ...NO_FILTER, q: 'صيدلية' }, shown: 3, total: 24 });
    expect(screen.getByRole('button', { name: 'مسح الفلاتر' })).toBeInTheDocument();
  });
});
