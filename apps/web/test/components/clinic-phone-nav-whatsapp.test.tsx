import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import ClinicPhoneNav from '../../app/_components/ClinicPhoneNav';
import { clinicTabFor } from '../../app/_lib/clinic-nav';

// «واتساب» في تنقل العيادة على الموبايل: الشاشة الجديدة بتفتح من تبويب «العيادة» زي باقي شاشات المكان، ومابتدخلش
// في تبويب تاني بالغلط.

describe('the clinic WhatsApp screen in the phone navigation', () => {
  it('sits under the clinic tab with the rest of the place screens', () => {
    expect(clinicTabFor('whatsapp')).toBe('clinic');
  });

  it('is one tap from the clinic tab, named in the clinic words', () => {
    const onView = vi.fn();
    render(
      <ClinicPhoneNav
        view="clinicHome"
        unread={0}
        canManage
        isOwner={false}
        hasDoctor={false}
        placeWord="العيادة"
        servicesTabWord="الخدمات"
        onView={onView}
        onLogout={vi.fn()}
      />,
    );
    const whatsapp = screen.getByRole('button', { name: 'واتساب' });
    fireEvent.click(whatsapp);
    expect(onView).toHaveBeenCalledWith('whatsapp');
  });
});
