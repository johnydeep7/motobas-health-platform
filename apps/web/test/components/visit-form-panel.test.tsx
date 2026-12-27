import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import VisitFormPanel from '../../app/_components/VisitFormPanel';
import type { VisitForm } from '../../app/_components/VisitFormPanel';

/**
 * «نموذج التخصص»: the visit screen draws whatever the owner wrote for the specialty. The tests below are the promise
 * that nothing about paediatrics or dentistry is baked into the screen: the fields come from the payload, and what the
 * doctor types goes back keyed by the field's own key.
 */
const paediatrics: VisitForm = {
  formId: 'form-1',
  specialty: { id: 'sp-children', nameAr: 'أطفال' },
  sections: [
    {
      id: 'sec-1',
      titleAr: 'القياسات',
      fields: [
        { id: 'f1', fieldKey: 'f1', labelAr: 'الوزن', type: 'NUMBER', unitAr: 'كجم', options: [], helpAr: null, isRequired: false },
        { id: 'f2', fieldKey: 'f2', labelAr: 'محيط الرأس', type: 'NUMBER', unitAr: 'سم', options: [], helpAr: null, isRequired: false },
      ],
    },
    {
      id: 'sec-2',
      titleAr: 'التطعيمات والتغذية',
      fields: [
        { id: 'f3', fieldKey: 'f3', labelAr: 'التطعيم المستحق', type: 'TEXT', unitAr: null, options: [], helpAr: null, isRequired: false },
        { id: 'f4', fieldKey: 'f4', labelAr: 'تاريخ التطعيم', type: 'DATE', unitAr: null, options: [], helpAr: null, isRequired: false },
      ],
    },
  ],
};

describe('the specialty visit form on a doctor screen', () => {
  it('draws every section and field the owner wrote, with its unit', () => {
    render(<VisitFormPanel form={paediatrics} bookingId="bk-1" initialAnswers={null} call={vi.fn()} />);
    expect(screen.getByText('القياسات')).toBeInTheDocument();
    expect(screen.getByText('التطعيمات والتغذية')).toBeInTheDocument();
    expect(screen.getByLabelText(/الوزن/)).toBeInTheDocument();
    expect(screen.getByLabelText(/محيط الرأس/)).toBeInTheDocument();
    expect(screen.getByLabelText(/تاريخ التطعيم/)).toHaveAttribute('type', 'date');
  });

  it('opens filled with what was saved before', () => {
    render(<VisitFormPanel form={paediatrics} bookingId="bk-1" initialAnswers={{ f1: 12.5, f3: 'الثنائي' }} call={vi.fn()} />);
    expect(screen.getByLabelText(/الوزن/)).toHaveValue(12.5);
    expect(screen.getByLabelText(/التطعيم المستحق/)).toHaveValue('الثنائي');
  });

  it('saves what the doctor typed on this visit, keyed by the field', async () => {
    const call = vi.fn(async () => ({ ok: true, status: 200, data: {} }));
    render(<VisitFormPanel form={paediatrics} bookingId="bk-1" initialAnswers={null} call={call} />);
    fireEvent.change(screen.getByLabelText(/الوزن/), { target: { value: '14.5' } });
    fireEvent.change(screen.getByLabelText(/التطعيم المستحق/), { target: { value: 'الثلاثي البكتيري' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ بيانات الزيارة' }));
    await waitFor(() => expect(call).toHaveBeenCalled());
    expect(call).toHaveBeenCalledWith('/me/doctor/bookings/bk-1/visit-form', 'PUT', {
      answers: { f1: '14.5', f3: 'الثلاثي البكتيري' },
    });
    expect(await screen.findByText('اتحفظت بيانات الزيارة.')).toBeInTheDocument();
  });

  it('shows the API message when a required field is refused, instead of pretending it saved', async () => {
    const call = vi.fn(async () => ({ ok: false, status: 400, data: { message: '«الوزن» مطلوب في الزيارة دي' } }));
    render(<VisitFormPanel form={paediatrics} bookingId="bk-1" initialAnswers={null} call={call} />);
    fireEvent.click(screen.getByRole('button', { name: 'حفظ بيانات الزيارة' }));
    expect(await screen.findByText('«الوزن» مطلوب في الزيارة دي')).toBeInTheDocument();
  });

  it('paints a tooth with the state picked above the map, the way a dentist says it', async () => {
    const dental: VisitForm = {
      formId: 'form-2',
      specialty: { id: 'sp-dental', nameAr: 'أسنان' },
      sections: [
        {
          id: 'sec-1',
          titleAr: 'فحص الفم',
          fields: [
            {
              id: 'f1',
              fieldKey: 'f1',
              labelAr: 'خريطة الأسنان',
              type: 'TOOTH_MAP',
              unitAr: null,
              options: ['سليم', 'تسوس', 'حشو'],
              helpAr: 'اختار الحالة من فوق وبعدين دوس على السن',
              isRequired: false,
            },
          ],
        },
      ],
    };
    const call = vi.fn(async () => ({ ok: true, status: 200, data: {} }));
    render(<VisitFormPanel form={dental} bookingId="bk-2" initialAnswers={null} call={call} />);
    fireEvent.click(screen.getByRole('button', { name: 'تسوس' }));
    fireEvent.click(screen.getByRole('button', { name: 'سن 11' }));
    expect(screen.getByRole('button', { name: 'سن 11: تسوس' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'حفظ بيانات الزيارة' }));
    await waitFor(() => expect(call).toHaveBeenCalled());
    expect(call).toHaveBeenCalledWith('/me/doctor/bookings/bk-2/visit-form', 'PUT', { answers: { f1: { '11': 'تسوس' } } });
  });
});
