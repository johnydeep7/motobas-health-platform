'use client';

import { useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { DayPicker } from 'react-day-picker';
import { format } from 'date-fns';
import { ar } from 'date-fns/locale';
import 'react-day-picker/style.css';
import { arabicDate, arabicDigits } from '../_lib/digits';

/** A yyyy-mm-dd string as a local calendar day, without letting the timezone shift the date. */
function fromISO(iso: string): Date | undefined {
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return undefined;
  const [y, m, d] = parts.map(Number);
  if (!y || !m || !d) return undefined;
  return new Date(y, m - 1, d);
}

function toISO(day: Date): string {
  const m = String(day.getMonth() + 1).padStart(2, '0');
  const d = String(day.getDate()).padStart(2, '0');
  return `${day.getFullYear()}-${m}-${d}`;
}

/** Month and year in Arabic, with Arabic-Indic digits: «ديسمبر ٢٠٢٦». */
const formatCaption = (month: Date) => arabicDigits(format(month, 'LLLL yyyy', { locale: ar }));
/** The weekday column heads in Arabic: س ح ن ث ر خ ج. */
const formatWeekdayName = (weekday: Date) => format(weekday, 'EEEEE', { locale: ar });
/** The day numbers in Arabic-Indic digits. */
const formatDay = (day: Date) => arabicDigits(format(day, 'd', { locale: ar }));

/** What a screen reader says for one day: the full Arabic date, with today and the chosen day named. */
const labels = {
  labelDayButton: (day: Date, modifiers: { today?: boolean; selected?: boolean }) => {
    const full = arabicDigits(format(day, 'EEEE d MMMM yyyy', { locale: ar }));
    return modifiers.today ? `النهاردة، ${full}` : modifiers.selected ? `${full}، المختار` : full;
  },
  labelNext: () => 'الشهر اللي بعده',
  labelPrevious: () => 'الشهر اللي قبله',
  labelMonthDropdown: () => 'الشهر',
  labelYearDropdown: () => 'السنة',
};

/**
 * A date the reader sees and picks in Arabic: the field shows dd/mm/yyyy in Arabic-Indic digits,
 * and tapping it opens an Arabic calendar (Saturday first, right to left) inside a Radix popover,
 * so Escape closes it and the keyboard moves through the days. The value handed back is the same
 * yyyy-mm-dd string the API takes, so nothing downstream changes.
 */
export default function DatePicker({ id, label, value, onChange, ariaLabel, placeholder }: {
  id?: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  ariaLabel?: string;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = fromISO(value);
  const name = ariaLabel ?? label ?? 'التاريخ';
  return <Popover.Root open={open} onOpenChange={setOpen}>
    <Popover.Trigger asChild>
      <button type="button" id={id} className="date-field-box" aria-label={name} aria-haspopup="dialog">
        <span aria-hidden="true">{selected ? arabicDate(value) : placeholder ?? 'اختار التاريخ'}</span>
      </button>
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content className="date-popover" align="start" sideOffset={6} aria-label={`تقويم ${name}`}>
        <DayPicker
          mode="single"
          selected={selected}
          defaultMonth={selected}
          onSelect={(day) => { if (day) { onChange(toISO(day)); setOpen(false); } }}
          locale={ar}
          dir="rtl"
          weekStartsOn={6}
          showOutsideDays
          formatters={{ formatCaption, formatWeekdayName, formatDay }}
          labels={labels}
        />
        <div className="date-popover-actions">
          <button type="button" onClick={() => setOpen(false)}>إقفال</button>
          {selected ? <button type="button" onClick={() => { onChange(''); setOpen(false); }}>مسح التاريخ</button> : null}
        </div>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>;
}
