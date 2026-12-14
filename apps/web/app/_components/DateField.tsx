'use client';

import { arabicDate } from '../_lib/digits';

/**
 * A date the reader sees as dd/mm/yyyy in Arabic-Indic digits, backed by the browser's own picker.
 * The native input stays in place, invisible and full size, so a tap anywhere on the field opens it.
 */
export default function DateField({ id, label, value, onChange, ariaLabel }: { id?: string; label?: string; value: string; onChange: (value: string) => void; ariaLabel?: string }) {
  return <span className="date-field">
    <span className="date-field-box" aria-hidden="true">{value ? arabicDate(value) : 'اختار التاريخ'}</span>
    <input id={id} type="date" value={value} aria-label={ariaLabel ?? label ?? 'التاريخ'} onChange={(e) => e.target.value && onChange(e.target.value)} />
  </span>;
}
