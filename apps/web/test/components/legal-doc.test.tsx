import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LegalDoc } from '../../app/_components/LegalDoc';

// The shell both policies share: it says the version line the owner wrote when it is given one, and keeps the built-in
// sentence for a page that has no line of its own (an older document, or one whose keys are not in the table yet).

vi.mock('../../app/_components/SiteHeader', () => ({ default: () => null }));

const base = {
  eyebrow: 'الخصوصية',
  title: 'سياسة الخصوصية',
  updated: '١ يناير ٢٠٢٧',
  version: '٣٫٠',
  effective: '٥ يناير ٢٠٢٧',
  intro: 'مقدمة.',
  blocks: [{ heading: 'بند', paragraphs: ['نص.'] }],
  other: { href: '/terms', label: 'الشروط' },
};

describe('the legal page shell', () => {
  it('says the line he wrote when it is given one', () => {
    render(<LegalDoc {...base} versionLine="نسخة ٣٫٠ · تسري من ٥ يناير ٢٠٢٧" />);

    expect(screen.getByText('نسخة ٣٫٠ · تسري من ٥ يناير ٢٠٢٧')).toBeInTheDocument();
    expect(screen.queryByText(/آخر تحديث: ١ يناير ٢٠٢٧/)).toBeNull();
  });

  it('keeps its own sentence when no line was given', () => {
    render(<LegalDoc {...base} />);

    const line = screen.getByText(/آخر تحديث: ١ يناير ٢٠٢٧/);
    expect(line).toBeInTheDocument();
    expect(line.textContent).toContain('النسخة ٣٫٠');
    expect(line.textContent).toContain('تسري من ٥ يناير ٢٠٢٧');
  });
});
