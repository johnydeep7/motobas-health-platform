import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ReportBars, ReportCard, ReportEmpty, ReportSkeleton, ReportStat, ReportStats } from '../../app/_components/ReportBlocks';

// «بلوكات التقرير»: the three blocks every report screen is built from, on their own.
//
// The panel test renders them through a report; these hold the rules the blocks themselves promise: a figure shows its
// comparison only when there is one, a bar carries its own value, and an empty list says so instead of drawing nothing.

describe('ReportStat', () => {
  it('shows the label, the figure and the line under it', () => {
    render(<ReportStat label="الزيارات" value="4,208" hint="312 مريض" />);
    expect(screen.getByText('الزيارات')).toBeInTheDocument();
    expect(screen.getByText('4,208')).toBeInTheDocument();
    expect(screen.getByText('312 مريض')).toBeInTheDocument();
  });

  it('prints no comparison at all when there is nothing to compare against', () => {
    const { container } = render(<ReportStat label="الزيارات" value="12" />);
    expect(container.querySelector('.rep-delta')).toBeNull();
  });

  it('draws the comparison when the caller has a real one, in the direction it went', () => {
    render(<ReportStat label="الزيارات" value="12" delta={{ text: 'أعلى بـ20% من الفترة اللي قبلها', direction: 'up' }} />);
    const chip = screen.getByText('أعلى بـ20% من الفترة اللي قبلها');
    expect(chip.className).toContain('is-up');
  });

  it('marks a fall that is bad news, and one that is not', () => {
    const { container: bad } = render(
      <ReportStat label="الغياب" value="9%" delta={{ text: 'أقل بـ5%', direction: 'down', good: false }} />,
    );
    expect(bad.querySelector('.rep-delta')?.className).toContain('is-bad');

    const { container: good } = render(<ReportStat label="الغياب" value="9%" delta={{ text: 'أقل بـ5%', direction: 'down' }} />);
    expect(good.querySelector('.rep-delta')?.className).not.toContain('is-bad');
  });

  it('says «زي الفترة اللي قبلها» as a flat chip', () => {
    const { container } = render(<ReportStat label="الزيارات" value="12" delta={{ text: 'زي الفترة اللي قبلها', direction: 'flat' }} />);
    expect(container.querySelector('.rep-delta')?.className).toContain('is-flat');
  });
});

describe('ReportStats', () => {
  it('holds its figures in one row', () => {
    const { container } = render(
      <ReportStats>
        <ReportStat label="أ" value="1" />
        <ReportStat label="ب" value="2" />
      </ReportStats>,
    );
    expect(container.querySelectorAll('.rep-stat')).toHaveLength(2);
  });
});

describe('ReportCard', () => {
  it('says what it measures before it draws anything', () => {
    const { container } = render(
      <ReportCard title="مسار الحجز" subtitle="كل حجز، ووصَل لفين" headline="1,240" headlineNote="من 1,900" footer="الحجز الملغي مش داخل">
        <p>الرسمة</p>
      </ReportCard>,
    );
    expect(screen.getByText('مسار الحجز')).toBeInTheDocument();
    expect(screen.getByText('كل حجز، ووصَل لفين')).toBeInTheDocument();
    expect(screen.getByText('1,240')).toBeInTheDocument();
    expect(screen.getByText('من 1,900')).toBeInTheDocument();
    expect(screen.getByText('الحجز الملغي مش داخل')).toBeInTheDocument();
    expect(screen.getByText('الرسمة')).toBeInTheDocument();
    expect(container.querySelector('.rep-card__foot')).not.toBeNull();
  });

  it('is a card with no headline when the caller gives none', () => {
    const { container } = render(<ReportCard title="بدون رقم" />);
    expect(container.querySelector('.rep-card__big')).toBeNull();
    expect(container.querySelector('.rep-card__foot')).toBeNull();
  });
});

describe('ReportBars', () => {
  it('gives every row its own value, in Western digits', () => {
    render(
      <ReportBars
        rows={[
          { key: 'a', label: 'كشف', value: 12 },
          { key: 'b', label: 'استشارة', value: 3 },
        ]}
        max={12}
      />,
    );
    expect(screen.getByText('كشف')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('says the list is empty instead of drawing an empty frame', () => {
    render(<ReportBars rows={[]} max={0} emptyLabel="مفيش زيارات في المدة دي." />);
    expect(screen.getByText('مفيش زيارات في المدة دي.')).toBeInTheDocument();
  });

  it('has a default sentence for an empty list', () => {
    render(<ReportBars rows={[]} max={0} />);
    expect(screen.getByText('مفيش بيانات في المدة دي.')).toBeInTheDocument();
  });

  it('does not let a bar run past the track when the value is above the maximum', () => {
    const { container } = render(<ReportBars rows={[{ key: 'a', label: 'أ', value: 40 }]} max={10} />);
    const fill = container.querySelector('.rep-bar__fill') as HTMLElement;
    expect(fill.style.width).toBe('100%');
  });

  it('keeps a visible sliver for a row that has one, and nothing for a row that has none', () => {
    const { container } = render(
      <ReportBars
        rows={[
          { key: 'a', label: 'أ', value: 1 },
          { key: 'b', label: 'ب', value: 0 },
        ]}
        max={1000}
      />,
    );
    const fills = container.querySelectorAll('.rep-bar__fill');
    expect((fills[0] as HTMLElement).style.width).toBe('2%');
    expect((fills[1] as HTMLElement).style.width).toBe('0%');
  });

  it('takes a fixed label width when the screen wants its columns to line up', () => {
    const { container } = render(<ReportBars rows={[{ key: 'a', label: 'أ', value: 1 }]} max={1} labelWidth={80} />);
    const label = container.querySelector('.rep-bar__label') as HTMLElement;
    expect(label.style.minWidth).toBe('80px');
  });
});

describe('ReportSkeleton', () => {
  it('draws the shape of what is coming, and says nothing to a screen reader', () => {
    const { container } = render(<ReportSkeleton blocks={3} />);
    expect(container.querySelector('.rep-skel')).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelectorAll('.rep-skel__stat')).toHaveLength(4);
    expect(container.querySelectorAll('.rep-skel__block')).toHaveLength(3);
  });

  it('draws two blocks unless it is told otherwise', () => {
    const { container } = render(<ReportSkeleton />);
    expect(container.querySelectorAll('.rep-skel__block')).toHaveLength(2);
  });
});

describe('ReportEmpty', () => {
  it('says what is missing, and what to do about it', () => {
    render(<ReportEmpty title="مفيش بيانات" body="وسّع المدة" />);
    expect(screen.getByText('مفيش بيانات')).toBeInTheDocument();
    expect(screen.getByText('وسّع المدة')).toBeInTheDocument();
  });

  it('works with a title alone', () => {
    const { container } = render(<ReportEmpty title="مفيش بيانات" />);
    expect(container.querySelector('.rep-empty__body')).toBeNull();
  });
});
