'use client';

import { useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { DayPicker, type DateRange } from 'react-day-picker';
import { ar } from 'date-fns/locale';
import 'react-day-picker/style.css';
import { arabicDate } from '../_lib/digits';
import { fromISO, toISO, formatters, labels } from './date-picker-parts';

/** «من ١٠/١٢/٢٠٢٦ إلى ١٥/١٢/٢٠٢٦», or the half that is chosen so far. */
function rangeText(from: string, to: string): string | null {
  if (from && to) return `من ${arabicDate(from)} إلى ${arabicDate(to)}`;
  if (from) return `من ${arabicDate(from)}`;
  if (to) return `إلى ${arabicDate(to)}`;
  return null;
}

/**
 * One control for a stretch of time. It opens the same Arabic calendar as the single
 * date field, picks a first day and a last day, and hands back two yyyy-mm-dd strings,
 * so a screen asking «من تاريخ / إلى تاريخ» no longer needs two separate fields.
 */
export default function DateRangePicker({
  label,
  from,
  to,
  onChange,
  placeholder,
}: {
  label: string;
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected: DateRange = { from: fromISO(from), to: fromISO(to) };
  const text = rangeText(from, to);
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button type="button" className="date-field-box date-range-box" aria-label={label} aria-haspopup="dialog">
          <span aria-hidden="true">{text ?? placeholder ?? 'اختار المدة'}</span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="date-popover" align="start" sideOffset={6} aria-label={`تقويم ${label}`}>
          <DayPicker
            mode="range"
            selected={selected}
            onSelect={(range) => {
              const nextFrom = range?.from ? toISO(range.from) : '';
              const nextTo = range?.to ? toISO(range.to) : '';
              onChange(nextFrom, nextTo);
              if (nextFrom && nextTo) setOpen(false);
            }}
            locale={ar}
            dir="rtl"
            weekStartsOn={6}
            formatters={formatters}
            labels={labels}
          />
          <div className="date-popover-actions">
            <button type="button" onClick={() => setOpen(false)}>
              إقفال
            </button>
            {from || to ? (
              <button
                type="button"
                onClick={() => {
                  onChange('', '');
                  setOpen(false);
                }}
              >
                مسح المدة
              </button>
            ) : null}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
