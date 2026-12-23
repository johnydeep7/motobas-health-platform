import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import PlaceView from '../../app/_components/PlaceView';
import type { SeoPlace } from '../../app/_lib/seo';

const pageUrl = 'https://motobas.test/directory/place/l1';
const base: SeoPlace = {
  id: 'l1',
  kind: 'CLINIC',
  nameAr: 'عيادة النور',
  specialtyAr: 'باطنة',
  villageNameAr: 'الروس',
  addressText: null,
  phone: null,
  verification: 'VERIFIED',
  hours: null,
  latitude: 31.3,
  longitude: 30.6,
};

describe('an approximate place says so where a patient acts on it', () => {
  it('warns above the buttons and says the directions lead to the approximate point', () => {
    render(
      <PlaceView
        listing={{ ...base, coordinatePrecision: 'approximate', coordinateBasisAr: 'مركز القرية' }}
        booking={null}
        pageUrl={pageUrl}
      />,
    );

    const note = screen.getByText(/إحداثيات المكان تقريبية: مركز القرية/);
    expect(note).toBeInTheDocument();
    expect(note.textContent).toContain('مش لباب المكان');
    expect(screen.getByRole('link', { name: 'الاتجاهات للنقطة التقريبية' })).toBeInTheDocument();
  });

  it('says the same thing next to the map, where a patient goes to see where it is', () => {
    render(
      <PlaceView
        listing={{ ...base, coordinatePrecision: 'approximate', coordinateBasisAr: 'مركز القرية' }}
        booking={null}
        pageUrl={pageUrl}
      />,
    );

    const mapNote = screen.getByText(/الخريطة بتوريك النقطة التقريبية: مركز القرية/);
    expect(mapNote).toBeInTheDocument();
    expect(mapNote.textContent).toContain('مش باب المكان');
  });

  it('says nothing extra for an exact point, and the directions are just directions', () => {
    render(<PlaceView listing={{ ...base, coordinatePrecision: 'exact' }} booking={null} pageUrl={pageUrl} />);

    expect(screen.queryByText(/إحداثيات المكان تقريبية/)).toBeNull();
    expect(screen.getByRole('link', { name: 'الاتجاهات' })).toBeInTheDocument();
  });

  it('says nothing when the record never said how good the point is', () => {
    render(<PlaceView listing={base} booking={null} pageUrl={pageUrl} />);
    expect(screen.queryByText(/إحداثيات المكان تقريبية/)).toBeNull();
    expect(screen.getByRole('link', { name: 'الاتجاهات' })).toBeInTheDocument();
  });
});
