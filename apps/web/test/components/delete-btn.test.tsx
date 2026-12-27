import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { DeleteBtn } from '../../app/admin/manage/shared';

/**
 * The confirm box refuses until the row's own identifier is typed. When the row shows nothing to type, the box says
 * that instead of asking for a name that is not on the screen — a refusal a person can act on.
 */
describe('the delete confirm box', () => {
  it('names every value it accepts, so the person knows what to type', () => {
    render(<DeleteBtn name="عيادة النور" accepts={['MTB-1234567890']} onDelete={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'حذف' }));
    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: 'صف مكرر في الدليل' } });
    fireEvent.change(screen.getByLabelText('تأكيد الاسم'), { target: { value: 'عيادة' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));

    expect(screen.getByText('اكتب بالظبط واحد من دول: عيادة النور أو MTB-1234567890.')).toBeInTheDocument();
  });

  it('says the row has nothing to type when it has no identifier, instead of asking for an empty name', () => {
    render(<DeleteBtn name="   " onDelete={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'حذف' }));
    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: 'صف مكرر في الدليل' } });
    fireEvent.change(screen.getByLabelText('تأكيد الاسم'), { target: { value: 'أي حاجة' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));

    expect(screen.getByText(/الصف ده مفيهوش قيمة تتكتب للتأكيد/)).toBeInTheDocument();
  });
});
