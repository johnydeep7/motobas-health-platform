import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import MedicalRecordPanel, { type MedicalField } from '../../app/_components/MedicalRecordPanel';

// «الملف الطبي»: one form drawn twice — the patient writes it, the doctor reads it.
//
// What this suite holds: a question the panel adds is drawn without a deploy, nothing is required, an empty answer
// clears one field and leaves the rest, and the read-only view shows only what was actually written.

const field = (over: Partial<MedicalField> = {}): MedicalField => ({
  key: 'blood_type',
  labelAr: 'فصيلة الدم',
  fieldType: 'SELECT',
  options: ['A+', 'A-', 'O+', 'O-'],
  helpAr: null,
  ...over,
});

const longField: MedicalField = {
  key: 'allergies',
  labelAr: 'الحساسية',
  fieldType: 'LONG_TEXT',
  options: [],
  helpAr: 'أدوية أو أكل',
};

describe('«الملف الطبي»', () => {
  it('draws every question the owner wrote, and none of them is required', () => {
    render(<MedicalRecordPanel fields={[field(), longField]} values={{}} editable onSave={async () => null} />);
    expect(screen.getByLabelText('فصيلة الدم')).toBeInTheDocument();
    expect(screen.getByLabelText('الحساسية')).toBeInTheDocument();
    expect(screen.getByText('أدوية أو أكل')).toBeInTheDocument();
    expect(screen.getByLabelText('فصيلة الدم')).not.toBeRequired();
    expect(screen.getByLabelText('الحساسية')).not.toBeRequired();
  });

  it('sends the whole file on save, including the answer the patient just cleared', async () => {
    const onSave = vi.fn(async () => null);
    render(
      <MedicalRecordPanel fields={[field(), longField]} values={{ blood_type: 'O+', allergies: 'بنسلين' }} editable onSave={onSave} />,
    );
    fireEvent.change(screen.getByLabelText('فصيلة الدم'), { target: { value: 'A-' } });
    fireEvent.change(screen.getByLabelText('الحساسية'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الملف الطبي' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith({ blood_type: 'A-', allergies: '' });
    expect(await screen.findByText(/اتحفظ الملف/)).toBeInTheDocument();
  });

  it('shows the refusal the server answered, and keeps what the patient typed', async () => {
    const onSave = vi.fn(async () => 'في إجابة مش مناسبة للحقل اللي هي فيه.');
    render(<MedicalRecordPanel fields={[longField]} values={{}} editable onSave={onSave} />);
    fireEvent.change(screen.getByLabelText('الحساسية'), { target: { value: 'بنسلين' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الملف الطبي' }));
    expect(await screen.findByText('في إجابة مش مناسبة للحقل اللي هي فيه.')).toBeInTheDocument();
    expect(screen.getByLabelText('الحساسية')).toHaveValue('بنسلين');
  });

  it('keeps an answer the new choices no longer contain instead of dropping it on the next save', () => {
    render(
      <MedicalRecordPanel fields={[field({ options: ['A+', 'A-'] })]} values={{ blood_type: 'AB+' }} editable onSave={async () => null} />,
    );
    expect(screen.getByLabelText('فصيلة الدم')).toHaveValue('AB+');
    expect(screen.getByRole('option', { name: 'AB+' })).toBeInTheDocument();
  });

  it('reads back only the answers that were written, and says so plainly when the file is empty', () => {
    const { rerender } = render(<MedicalRecordPanel fields={[field(), longField]} values={{ blood_type: 'O+', allergies: '' }} />);
    expect(screen.getByText('فصيلة الدم')).toBeInTheDocument();
    expect(screen.getByText('O+')).toBeInTheDocument();
    expect(screen.queryByText('الحساسية')).not.toBeInTheDocument();
    rerender(<MedicalRecordPanel fields={[field(), longField]} values={{}} />);
    expect(screen.getByText('المريض لسه ما كتبش حاجة في ملفه الطبي.')).toBeInTheDocument();
  });

  it('says so when the panel has no question at all, rather than drawing an empty form', () => {
    render(<MedicalRecordPanel fields={[]} values={{}} editable onSave={async () => null} />);
    expect(screen.getByText('مفيش أسئلة في الملف الطبي دلوقتي.')).toBeInTheDocument();
  });
});
