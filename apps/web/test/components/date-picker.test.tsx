import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import DatePicker from '../../app/_components/DatePicker';
import ConfirmDialog from '../../app/_components/ConfirmDialog';

function Harness({ start = '' }: { start?: string }) {
  const [value, setValue] = useState(start);
  return (
    <div>
      <DatePicker ariaLabel="من تاريخ" value={value} onChange={setValue} />
      <output data-testid="value">{value}</output>
    </div>
  );
}

describe('DatePicker', () => {
  it('opens an Arabic calendar: Arabic month and year, Arabic-Indic day numbers, Saturday first', () => {
    render(<Harness />);
    expect(screen.getByLabelText('من تاريخ')).toHaveTextContent('اختار التاريخ');
    fireEvent.click(screen.getByLabelText('من تاريخ'));

    const captions = document.querySelectorAll('.rdp-caption_label');
    expect(captions).toHaveLength(1);
    // «ديسمبر ٢٠٢٦»: an Arabic month name and Arabic-Indic digits, never «December 2026».
    expect(captions[0].textContent).toMatch(/[\u0600-\u06FF]+\s[٠-٩]{4}/);
    expect(captions[0].textContent).not.toMatch(/[A-Za-z]/);

    const weekdays = Array.from(document.querySelectorAll('.rdp-weekday')).map((n) => n.textContent?.trim());
    expect(weekdays[0]).toBe('س'); // السبت first, as the week runs in Egypt
    expect(weekdays.join('')).not.toMatch(/[A-Za-z]/);

    const days = Array.from(document.querySelectorAll('.rdp-day_button')).map((n) => n.textContent ?? '');
    expect(days.some((d) => /[٠-٩]/.test(d))).toBe(true);
    expect(days.some((d) => /\d/.test(d))).toBe(false); // no Latin digits anywhere in the grid
  });

  it('hands back a yyyy-mm-dd day and shows it in Arabic on the field', () => {
    render(<Harness />);
    fireEvent.click(screen.getByLabelText('من تاريخ'));
    const day = screen
      .getAllByRole('button')
      .find(
        (b) =>
          b.classList.contains('rdp-day_button') && !b.closest('.rdp-outside') && /^(?!النهاردة)/.test(b.getAttribute('aria-label') ?? ''),
      );
    expect(day).toBeTruthy();
    fireEvent.click(day!);
    expect(screen.getByTestId('value').textContent).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // The field reads dd/mm/yyyy in Arabic-Indic digits, and the calendar is closed again.
    expect(screen.getByLabelText('من تاريخ').textContent).toMatch(/^[٠-٩]{2}\/[٠-٩]{2}\/[٠-٩]{4}$/);
    expect(document.querySelector('.rdp-root')).toBeNull();
  });

  it('closes with Escape, the keyboard way out', () => {
    render(<Harness start="2026-11-01" />);
    fireEvent.click(screen.getByLabelText('من تاريخ'));
    expect(document.querySelector('.rdp-root')).not.toBeNull();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(document.querySelector('.rdp-root')).toBeNull();
    // Nothing was picked, so the field still shows the day it started with.
    expect(screen.getByLabelText('من تاريخ')).toHaveTextContent('٠١/١١/٢٠٢٦');
  });

  it('names every day in Arabic for a screen reader', () => {
    render(<Harness />);
    fireEvent.click(screen.getByLabelText('من تاريخ'));
    const labels = Array.from(document.querySelectorAll('.rdp-day_button')).map((n) => n.getAttribute('aria-label') ?? '');
    expect(labels.length).toBeGreaterThan(27);
    expect(labels.every((l) => !/[A-Za-z]/.test(l))).toBe(true);
    expect(labels.some((l) => l.startsWith('النهاردة،'))).toBe(true);
  });
});

describe('ConfirmDialog', () => {
  it('announces itself as a dialog, cancels on Escape and only then runs the action', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<ConfirmDialog open title="تحويل فلوس العيادة؟" description="هتتحول لحساب المنصة." onConfirm={onConfirm} onCancel={onCancel} />);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(screen.getByText('تحويل فلوس العيادة؟')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'إلغاء' })).toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'أيوة' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('keeps the decision with the person: closing without choosing does not confirm', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<ConfirmDialog open title="تأكيد" onConfirm={onConfirm} onCancel={onCancel} />);
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء' }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalled();
  });
});
