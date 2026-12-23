import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import FacilityPagePanel from '../../app/_components/FacilityPagePanel';

/**
 * The Google checklist on the facility page reports «مواعيد العمل» as missing when the branch has no weekly hours.
 * The line under it used to tell the owner to fill that in from «مواعيد العمل», which is the screen that publishes
 * bookable slots per service and never writes the hours the checklist reads. An owner who followed the instruction
 * stayed on «ناقص» forever. The line must name «بيانات العيادة», where the weekly hours are actually typed.
 */
const page = {
  items: [],
  offers: [],
  photos: [],
  seo: {
    fields: [{ key: 'hours', label: 'مواعيد العمل', hint: 'أيام وساعات العمل.', done: false }],
    done: 0,
    total: 1,
    ready: false,
    values: { about: '', address: 'شارع الجمهورية', phone: '01000000000', latitude: null, longitude: null },
  },
};
const call = async () => ({ ok: true, status: 200, data: page });

describe('the facility page points at the screen that writes the hours the checklist reads', () => {
  it('names «بيانات العيادة» for the weekly hours and keeps «مواعيد العمل» for booking slots', async () => {
    render(<FacilityPagePanel call={call} branchId="b1" organizationId="o1" />);
    await waitFor(() => expect(screen.getByText(/بيانات العيادة/)).toBeTruthy());
    const hint = screen.getByText(/بيانات العيادة/).textContent ?? '';
    expect(hint).toContain('بيانات العيادة');
    expect(hint).toContain('مواعيد العمل');
    expect(hint.indexOf('بيانات العيادة')).toBeLessThan(hint.indexOf('مواعيد العمل'));
  });
});
