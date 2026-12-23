import { fireEvent, screen } from '@testing-library/react';
import { format } from 'date-fns';
import { ar } from 'date-fns/locale';
import { arabicDigits, normalizeDigits } from '../../app/_lib/digits';

/** «نوفمبر ٢٠٢٦» — what the calendar writes above the days, built the same way the picker builds it. */
function caption(monthIndex: number, year: number): string {
  return arabicDigits(format(new Date(year, monthIndex, 1), 'LLLL yyyy', { locale: ar }));
}

/** The month and year the calendar is showing right now. */
function shownCaption(): string {
  const node = document.querySelector('.rdp-caption_label');
  return (node?.textContent ?? '').trim();
}

/** Walk the calendar to the month of `iso` with its own arrows, then click the day. */
export function pickDate(trigger: string | RegExp, iso: string) {
  fireEvent.click(screen.getByLabelText(trigger));
  const [year, month, day] = iso.split('-').map(Number);
  const wanted = caption(month - 1, year);
  for (let i = 0; i < 36 && shownCaption() !== wanted; i += 1) {
    const shown = shownCaption();
    const shownYear = Number(normalizeDigits(shown.split(/\s+/).pop() ?? '0'));
    const shownMonth = new Date(`${shownYear}-01-01`).getMonth();
    const name = shown.split(/\s+/)[0] ?? '';
    const shownIndex = Array.from({ length: 12 }, (_, m) => format(new Date(2026, m, 1), 'LLLL', { locale: ar })).indexOf(name);
    const forward = shownYear !== year ? year > shownYear : (shownIndex >= 0 ? shownIndex : shownMonth) < month - 1;
    fireEvent.click(screen.getByRole('button', { name: forward ? 'الشهر اللي بعده' : 'الشهر اللي قبله' }));
  }
  const dayNumber = arabicDigits(String(day));
  const target = screen
    .getAllByRole('button')
    .filter((b) => b.classList.contains('rdp-day_button'))
    .find((b) => !b.closest('.rdp-outside') && (b.getAttribute('aria-label') ?? '').split(/[،\s]+/).includes(dayNumber));
  if (!target) throw new Error(`day ${iso} is not on the calendar`);
  fireEvent.click(target);
}

/** Open the calendar on a field and close it again with Escape, which is the keyboard way out. */
export function openAndEscape(trigger: string | RegExp) {
  fireEvent.click(screen.getByLabelText(trigger));
  const grid = screen.getByRole('grid');
  fireEvent.keyDown(grid, { key: 'Escape' });
}
