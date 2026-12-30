import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReportHeat } from '../../app/_components/ReportBlocks';

/**
 * «أوقات الزحمة» is a grid, not a table: it keeps only the hours that carry bookings, leaves an empty hour blank rather
 * than shading it, and names the busiest square in words. Those three promises are what this holds.
 */
const WEEK = ['السبت', 'الأحد', 'الاثنين'];

describe('ReportHeat', () => {
  it('keeps only the hours around the busy ones, plus one either side', () => {
    const { container } = render(
      <ReportHeat
        weekdays={WEEK}
        max={4}
        cells={[
          { weekday: 0, hour: 10, n: 2 },
          { weekday: 1, hour: 11, n: 4 },
        ]}
      />,
    );
    // Hours 9 to 12 = four columns, whatever the week holds outside them.
    expect(container.querySelectorAll('.rep-heat__hour')).toHaveLength(4);
    expect(container.querySelectorAll('.rep-heat .rep-heat__cell')).toHaveLength(WEEK.length * 4);
  });

  it('leaves an hour with no bookings blank instead of shading it', () => {
    const { container } = render(<ReportHeat weekdays={WEEK} max={4} cells={[{ weekday: 0, hour: 10, n: 2 }]} />);
    const blank = container.querySelectorAll('.rep-heat .rep-heat__cell.l0');
    expect(blank.length).toBeGreaterThan(0);
  });

  it('marks the busiest square and names it under the grid', () => {
    const { container } = render(
      <ReportHeat
        weekdays={WEEK}
        max={4}
        cells={[
          { weekday: 0, hour: 10, n: 1 },
          { weekday: 2, hour: 12, n: 4 },
        ]}
      />,
    );
    expect(container.querySelectorAll('.rep-heat .rep-heat__cell.is-peak')).toHaveLength(1);
    expect(screen.getByText(/الأكتر: الاثنين الساعة ١٢ · ٤ حجز/)).toBeInTheDocument();
  });

  it('says there is nothing to draw rather than drawing an empty week', () => {
    render(<ReportHeat weekdays={WEEK} max={1} cells={[]} />);
    expect(screen.getByText('مفيش حجوزات في المدة دي.')).toBeInTheDocument();
  });
});
