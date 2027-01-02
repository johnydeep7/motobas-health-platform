import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DeleteBtn, EditBtn, ReasonBtn, errOf, parseMapLink, parseWindows, withLocation } from '../../app/admin/manage/shared';

// The pieces every tab of the panel shares: the delete/edit/reason buttons, the words the API's errors turn into, and
// the two parsers behind opening hours and a pasted map link. They are tested here once instead of once per tab.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

describe('errOf - what he reads when the API refuses', () => {
  it("uses the API's own Arabic when it sent one", () => {
    expect(errOf({ messageAr: '  المنشأة موجودة.  ' })).toBe('المنشأة موجودة.');
  });

  it('reads the first message when the API sent a list', () => {
    expect(typeof errOf({ message: ['field is required'] })).toBe('string');
  });

  it('falls back to a plain Arabic line when there is nothing to read', () => {
    expect(errOf({})).toBe('العملية فشلت.');
  });
});

describe('parseWindows - the opening hours of a day', () => {
  it('reads one window, several windows, and a window that ends after midnight', () => {
    expect(parseWindows('09:00-14:00')).toEqual({ windows: [{ opensAt: '09:00', closesAt: '14:00', endsNextDay: false }], error: '' });
    expect(parseWindows('09:00-14:00، 17:00-21:00').windows).toHaveLength(2);
    expect(parseWindows('08:00-01:00+1')).toEqual({ windows: [{ opensAt: '08:00', closesAt: '01:00', endsNextDay: true }], error: '' });
  });

  it('pads a single-digit hour so the API gets one shape', () => {
    expect(parseWindows('9:00-14:30').windows[0]).toEqual({ opensAt: '09:00', closesAt: '14:30', endsNextDay: false });
  });

  it('refuses what it cannot read, and says what it found', () => {
    expect(parseWindows('من ٩ لـ ٢').error).toContain('اكتب الوقت بالشكل 09:00-14:00');
    expect(parseWindows('25:00-26:00').error).toContain('مش صحيح');
    expect(parseWindows('09:00-09:00').error).toContain('مش ممكن يكونوا نفس الحاجة');
  });

  it('refuses a window that closes before it opens unless it says +1', () => {
    expect(parseWindows('14:00-09:00').error).toContain('وقت الإغلاق لازم يكون بعد الفتح');
    expect(parseWindows('09:00-14:00+1').error).toContain('لو كتبت +1 وقت الإغلاق لازم يكون قبل الفتح');
  });

  it('allows only one past-midnight window, and only on its own', () => {
    expect(parseWindows('20:00-02:00+1، 20:00-02:00+1').error).toContain('فترة واحدة بس في اليوم');
    expect(parseWindows('09:00-14:00، 20:00-02:00+1').error).toContain('لازم تكون لوحدها في اليوم');
  });

  it('treats an empty day as no windows and no error', () => {
    expect(parseWindows('')).toEqual({ windows: [], error: '' });
  });
});

describe('parseMapLink - a pasted map link or two coordinates', () => {
  it('reads the coordinates out of the shapes Google Maps produces', () => {
    expect(parseMapLink('https://www.google.com/maps/@31.3123,30.0632,17z')).toEqual({ latitude: 31.3123, longitude: 30.0632 });
    expect(parseMapLink('https://maps.google.com/?q=31.3,30.6')).toEqual({ latitude: 31.3, longitude: 30.6 });
    expect(parseMapLink('https://www.google.com/maps/place/x/data=!3d31.31!4d30.06')).toEqual({ latitude: 31.31, longitude: 30.06 });
    expect(parseMapLink('https://example.com/x?mlat=31.31&mlon=30.06')).toEqual({ latitude: 31.31, longitude: 30.06 });
    expect(parseMapLink('31.30,30.60')).toEqual({ latitude: 31.3, longitude: 30.6 });
  });

  it('refuses a short link, a link with no coordinates, and a coordinate out of range', () => {
    expect(parseMapLink('https://goo.gl/maps/abc')).toBeNull();
    expect(parseMapLink('https://www.google.com/maps/place/عيادة')).toBeNull();
    expect(parseMapLink('95.0,30.6')).toBeNull();
  });
});

describe('withLocation - the body a branch edit sends', () => {
  it('turns the pasted link into latitude and longitude and drops the link itself', () => {
    expect(withLocation({ name: 'فرع', mapUrl: '31.30,30.60' })).toEqual({
      body: { name: 'فرع', latitude: 31.3, longitude: 30.6 },
      error: '',
    });
  });

  it('leaves the body alone when there is no link', () => {
    expect(withLocation({ name: 'فرع', mapUrl: '' })).toEqual({ body: { name: 'فرع' }, error: '' });
  });

  it('refuses a link it cannot read, and says why short links do not work', () => {
    const result = withLocation({ name: 'فرع', mapUrl: 'https://goo.gl/maps/abc' });
    expect(result.error).toContain('اللينكات المختصرة (goo.gl) مش بتشتغل');
    expect(result.body).toEqual({ name: 'فرع' });
  });
});

describe('DeleteBtn - nothing is deleted by one press', () => {
  it('asks for a reason and the exact name, and stays open when either is wrong', async () => {
    const onDelete = vi.fn(async () => '');
    render(<DeleteBtn name="عيادة النور" onDelete={onDelete} />);

    fireEvent.click(screen.getByRole('button', { name: 'حذف' }));
    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: 'خطأ' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));
    expect(await screen.findByText('اكتب سبب 5 حروف على الأقل.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: 'اتقفلت خلاص' } });
    fireEvent.change(screen.getByLabelText('تأكيد الاسم'), { target: { value: 'اسم غلط' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));
    // The refusal names what it accepts instead of just saying no: the box asks for a name and the value it wants may
    // be a reference, and a screen that only refuses leaves him guessing.
    expect(await screen.findByText('اكتب بالظبط واحد من دول: عيادة النور.')).toBeInTheDocument();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('deletes with the trimmed reason once the name matches, and closes', async () => {
    const onDelete = vi.fn(async () => '');
    render(<DeleteBtn name="عيادة النور" accepts={['نور']} onDelete={onDelete} />);

    fireEvent.click(screen.getByRole('button', { name: 'حذف' }));
    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: '  اتقفلت خلاص  ' } });
    fireEvent.change(screen.getByLabelText('تأكيد الاسم'), { target: { value: 'نور' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));

    await waitFor(() => expect(onDelete).toHaveBeenCalledWith('اتقفلت خلاص'));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'تأكيد الحذف' })).not.toBeInTheDocument());
  });

  it("keeps the box open and shows the server's reason when the delete is refused", async () => {
    const onDelete = vi.fn(async () => 'المنشأة فيها فروع.');
    render(<DeleteBtn name="عيادة النور" onDelete={onDelete} />);

    fireEvent.click(screen.getByRole('button', { name: 'حذف' }));
    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: 'اتقفلت خلاص' } });
    fireEvent.change(screen.getByLabelText('تأكيد الاسم'), { target: { value: 'عيادة النور' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));

    expect(await screen.findByText('المنشأة فيها فروع.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'تأكيد الحذف' })).toBeInTheDocument();
  });

  it('closes without deleting when he backs out', () => {
    const onDelete = vi.fn(async () => '');
    render(<DeleteBtn name="عيادة النور" onDelete={onDelete} />);

    fireEvent.click(screen.getByRole('button', { name: 'حذف' }));
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء' }));

    expect(screen.getByRole('button', { name: 'حذف' })).toBeInTheDocument();
    expect(onDelete).not.toHaveBeenCalled();
  });
});

describe('ReasonBtn - one reason in front of one action', () => {
  it('will not run the action without five letters', async () => {
    const onRun = vi.fn(async () => '');
    render(<ReasonBtn label="توثيق" onRun={onRun} />);

    fireEvent.click(screen.getByRole('button', { name: 'توثيق' }));
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'تم' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));

    expect(await screen.findByText('اكتب سبب 5 حروف على الأقل.')).toBeInTheDocument();
    expect(onRun).not.toHaveBeenCalled();
  });

  it('runs with the trimmed reason, then closes and clears it', async () => {
    const onRun = vi.fn(async () => '');
    render(<ReasonBtn label="توثيق" onRun={onRun} />);

    fireEvent.click(screen.getByRole('button', { name: 'توثيق' }));
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: '  اتأكدنا من الترخيص  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));

    await waitFor(() => expect(onRun).toHaveBeenCalledWith('اتأكدنا من الترخيص'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'توثيق' })).toBeInTheDocument());
  });

  it('shows the message the action returned and keeps the box open', async () => {
    const onRun = vi.fn(async () => 'مش مسموح.');
    render(<ReasonBtn label="توثيق" onRun={onRun} />);

    fireEvent.click(screen.getByRole('button', { name: 'توثيق' }));
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'اتأكدنا من الترخيص' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));

    expect(await screen.findByText('مش مسموح.')).toBeInTheDocument();
    expect(screen.getByLabelText('سبب القرار')).toHaveValue('اتأكدنا من الترخيص');
  });
});

describe('EditBtn - only what he changed goes out', () => {
  it('sends only the fields that changed, and closes when the save answers nothing', async () => {
    const onSave = vi.fn(async () => '');
    render(<EditBtn fields={[{ key: 'name', label: 'الاسم', value: 'عيادة النور' }]} onSave={onSave} />);

    fireEvent.click(screen.getByRole('button', { name: 'تعديل' }));
    fireEvent.change(screen.getByLabelText('الاسم'), { target: { value: 'عيادة النور الجديدة' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ name: 'عيادة النور الجديدة' }, ''));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'حفظ' })).not.toBeInTheDocument());
  });

  it('refuses to save when nothing changed', async () => {
    const onSave = vi.fn(async () => '');
    render(<EditBtn fields={[{ key: 'name', label: 'الاسم', value: 'عيادة النور' }]} onSave={onSave} />);

    fireEvent.click(screen.getByRole('button', { name: 'تعديل' }));
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));

    expect(await screen.findByText('مفيش تغيير.')).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('drops a field he emptied instead of sending an empty string', async () => {
    const onSave = vi.fn(async () => '');
    render(<EditBtn fields={[{ key: 'phone', label: 'التليفون', value: '01000000000' }]} onSave={onSave} />);

    fireEvent.click(screen.getByRole('button', { name: 'تعديل' }));
    fireEvent.change(screen.getByLabelText('التليفون'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));

    expect(await screen.findByText('مفيش تغيير.')).toBeInTheDocument();
  });

  it('keeps an emptied clearable field so the caller can clear it', async () => {
    const onSave = vi.fn(async () => '');
    render(<EditBtn clearable={['price']} fields={[{ key: 'price', label: 'السعر', value: 150, type: 'number' }]} onSave={onSave} />);

    fireEvent.click(screen.getByRole('button', { name: 'تعديل' }));
    fireEvent.change(screen.getByLabelText('السعر'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));

    // '' and not «مفيش تغيير»: the tab turns it into a null price, which is the only way back to «مش مسجّل».
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ price: '' }, ''));
  });

  it('sends a number as a number, and a chosen option as its value', async () => {
    const onSave = vi.fn(async () => '');
    render(
      <EditBtn
        fields={[
          { key: 'capacity', label: 'السعة', value: 2, type: 'number' },
          {
            key: 'mode',
            label: 'طريقة الحجز',
            value: 'REQUEST',
            type: 'select',
            options: [
              ['REQUEST', 'طلب'],
              ['DIRECT', 'مباشر'],
            ],
          },
        ]}
        onSave={onSave}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'تعديل' }));
    fireEvent.change(screen.getByLabelText('السعة'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('طريقة الحجز'), { target: { value: 'DIRECT' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ capacity: 5, mode: 'DIRECT' }, ''));
  });

  it('will not save a change that needs a reason until the reason is written', async () => {
    const onSave = vi.fn(async () => '');
    render(<EditBtn needReason fields={[{ key: 'name', label: 'الاسم', value: 'أحمد' }]} onSave={onSave} />);

    fireEvent.click(screen.getByRole('button', { name: 'تعديل' }));
    fireEvent.change(screen.getByLabelText('الاسم'), { target: { value: 'أحمد سعيد' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));
    expect(await screen.findByText('اكتب سبب 5 حروف على الأقل.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('سبب التعديل'), { target: { value: 'الاسم في البطاقة' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ name: 'أحمد سعيد' }, 'الاسم في البطاقة'));
  });

  it("keeps the form open and shows the API's reason when the save is refused", async () => {
    const onSave = vi.fn(async () => 'الاسم مستخدم بالفعل.');
    render(<EditBtn fields={[{ key: 'name', label: 'الاسم', value: 'عيادة النور' }]} onSave={onSave} />);

    fireEvent.click(screen.getByRole('button', { name: 'تعديل' }));
    fireEvent.change(screen.getByLabelText('الاسم'), { target: { value: 'عيادة تانية' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));

    expect(await screen.findByText('الاسم مستخدم بالفعل.')).toBeInTheDocument();
    expect(screen.getByLabelText('الاسم')).toHaveValue('عيادة تانية');
  });
});
