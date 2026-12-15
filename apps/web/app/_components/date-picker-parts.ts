import { format } from 'date-fns';
import { ar } from 'date-fns/locale';
import { arabicDigits } from '../_lib/digits';

/** A yyyy-mm-dd string as a local calendar day, without letting the timezone shift the date. */
export function fromISO(iso: string): Date | undefined {
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return undefined;
  const [y, m, d] = parts.map(Number);
  if (!y || !m || !d) return undefined;
  return new Date(y, m - 1, d);
}

export function toISO(day: Date): string {
  const m = String(day.getMonth() + 1).padStart(2, '0');
  const d = String(day.getDate()).padStart(2, '0');
  return `${day.getFullYear()}-${m}-${d}`;
}

/** Month and year in Arabic, with Arabic-Indic digits: «ديسمبر ٢٠٢٦». */
export const formatCaption = (month: Date) => arabicDigits(format(month, 'LLLL yyyy', { locale: ar }));
/** The weekday column heads in Arabic: س ح ن ث ر خ ج. */
export const formatWeekdayName = (weekday: Date) => format(weekday, 'EEEEE', { locale: ar });
/** The day numbers in Arabic-Indic digits. */
export const formatDay = (day: Date) => arabicDigits(format(day, 'd', { locale: ar }));

/** What a screen reader says for one day: the full Arabic date, with today and the chosen day named. */
export const labels = {
  labelDayButton: (day: Date, modifiers: { today?: boolean; selected?: boolean }) => {
    const full = arabicDigits(format(day, 'EEEE d MMMM yyyy', { locale: ar }));
    return modifiers.today ? `النهاردة، ${full}` : modifiers.selected ? `${full}، المختار` : full;
  },
  labelNext: () => 'الشهر اللي بعده',
  labelPrevious: () => 'الشهر اللي قبله',
  labelMonthDropdown: () => 'الشهر',
  labelYearDropdown: () => 'السنة',
};

/** The formatters every Arabic calendar in the panel shares. */
export const formatters = { formatCaption, formatWeekdayName, formatDay };
