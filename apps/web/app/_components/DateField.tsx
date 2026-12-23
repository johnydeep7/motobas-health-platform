'use client';

import DatePicker from './DatePicker';

/**
 * A date the reader sees as dd/mm/yyyy in Arabic-Indic digits, picked from an Arabic calendar.
 * Kept as its own name because the reports, the staff day picker and the clinic panels all use it.
 */
export default function DateField({
  id,
  label,
  value,
  onChange,
  ariaLabel,
}: {
  id?: string;
  label?: string;
  value: string;
  onChange: (value: string) => void;
  ariaLabel?: string;
}) {
  return (
    <span className="date-field">
      <DatePicker id={id} label={label} value={value} onChange={onChange} ariaLabel={ariaLabel} />
    </span>
  );
}
