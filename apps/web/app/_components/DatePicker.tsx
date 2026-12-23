'use client';

import { useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { DayPicker } from 'react-day-picker';
import { ar } from 'date-fns/locale';
import 'react-day-picker/style.css';
import { arabicDate } from '../_lib/digits';
import { fromISO, toISO, formatters, labels } from './date-picker-parts';

/**
 * A date the reader sees and picks in Arabic: the field shows dd/mm/yyyy in Arabic-Indic digits,
 * and tapping it opens an Arabic calendar (Saturday first, right to left) inside a Radix popover,
 * so Escape closes it and the keyboard moves through the days. The value handed back is the same
 * yyyy-mm-dd string the API takes, so nothing downstream changes.
 */
export default function DatePicker({
  id,
  label,
  value,
  onChange,
  ariaLabel,
  placeholder,
}: {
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
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button type="button" id={id} className="date-field-box" aria-label={name} aria-haspopup="dialog">
          <span aria-hidden="true">{selected ? arabicDate(value) : (placeholder ?? 'اختار التاريخ')}</span>
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content className="date-popover" align="start" sideOffset={6} aria-label={`تقويم ${name}`}>
          <DayPicker
            mode="single"
            selected={selected}
            defaultMonth={selected}
            onSelect={(day) => {
              if (day) {
                onChange(toISO(day));
                setOpen(false);
              }
            }}
            locale={ar}
            dir="rtl"
            weekStartsOn={6}
            showOutsideDays
            formatters={formatters}
            labels={labels}
          />
          <div className="date-popover-actions">
            <button type="button" onClick={() => setOpen(false)}>
              إقفال
            </button>
            {selected ? (
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  setOpen(false);
                }}
              >
                مسح التاريخ
              </button>
            ) : null}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
