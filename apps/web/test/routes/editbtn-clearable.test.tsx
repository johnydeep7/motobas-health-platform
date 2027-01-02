import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { EditBtn } from '../../app/admin/manage/shared';

/**
 * صندوق التعديل لوحده: الخانة اللي في `clearable` بتوصل للحفظ كـ`''`.
 *
 * The panel-level test that empties a facility's section and expects a `null` on the wire failed on `main` while the
 * same interaction passed in the other tabs. This file takes the panel out of the question: it renders the edit box
 * on its own and watches what it hands to `onSave`, so the next failure names the box or the screen, never both.
 */

describe('EditBtn: a clearable box', () => {
  it('hands the emptied value to onSave', async () => {
    const onSave = vi.fn(async () => '');
    render(
      <EditBtn
        clearable={['specialtyAr']}
        fields={[{ key: 'specialtyAr', label: 'التخصص (القسم في الدليل)', value: 'أطفال' }]}
        onSave={onSave}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'تعديل' }));
    fireEvent.change(screen.getByLabelText('التخصص (القسم في الدليل)'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));

    expect(onSave).toHaveBeenCalledWith({ specialtyAr: '' }, '');
  });

  it('says there is nothing to save when the same box is not clearable', async () => {
    const onSave = vi.fn(async () => '');
    render(<EditBtn fields={[{ key: 'specialtyAr', label: 'التخصص (القسم في الدليل)', value: 'أطفال' }]} onSave={onSave} />);

    fireEvent.click(screen.getByRole('button', { name: 'تعديل' }));
    fireEvent.change(screen.getByLabelText('التخصص (القسم في الدليل)'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));

    expect(await screen.findByText('مفيش تغيير.')).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });
});
