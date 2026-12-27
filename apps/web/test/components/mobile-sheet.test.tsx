import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import MobileSheet from '../../app/_components/MobileSheet';
import type { SheetGroup } from '../../app/_components/MobileSheet';

/**
 * The sheet is the phone's whole navigation for the clinic panel, so what it does when a row opens a second view is
 * behaviour, not decoration: the surface must not be replaced by a page, the way back must be where the close control
 * was, and the focus must come back to the row that opened the view rather than to the top of the page.
 */
describe('the sheet from the bottom', () => {
  const groups: SheetGroup[] = [
    {
      title: 'الفريق والحساب',
      rows: [
        { key: 'team', label: 'فريق العمل', href: '/staff/team' },
        {
          key: 'logout',
          label: 'خروج',
          danger: true,
          detail: {
            title: 'خروج من الحساب',
            body: (close: () => void) => (
              <button type="button" onClick={close}>
                سيبها
              </button>
            ),
          },
        },
      ],
    },
  ];

  it('opens the second view inside the same sheet instead of closing it', () => {
    const onClose = vi.fn();
    render(<MobileSheet open title="المزيد" groups={groups} onClose={onClose} />);

    fireEvent.click(document.querySelector('[data-sheet-row="logout"]') as HTMLElement);

    const sheet = screen.getByRole('dialog');
    expect(sheet.getAttribute('aria-label')).toBe('خروج من الحساب');
    expect(onClose).not.toHaveBeenCalled();
    // The list is gone from the surface: the row that was pressed is not still sitting under the view.
    expect(document.querySelector('[data-sheet-row="logout"]')).toBeNull();
  });

  it('takes the whole screen for the second view, with the title still in the head', () => {
    render(<MobileSheet open title="المزيد" groups={groups} onClose={vi.fn()} />);

    fireEvent.click(document.querySelector('[data-sheet-row="logout"]') as HTMLElement);

    const sheet = screen.getByRole('dialog');
    expect(sheet.className).toContain('is-full');
    // The heading is the first thing in the sheet's own head, in both states.
    const head = sheet.querySelector('.m-sheet-head');
    expect(head?.querySelector('h2')?.textContent).toBe('خروج من الحساب');
  });

  it('goes back to the list and puts the focus on the row that opened the view', () => {
    render(<MobileSheet open title="المزيد" groups={groups} onClose={vi.fn()} />);
    const opener = document.querySelector('[data-sheet-row="logout"]') as HTMLElement;

    fireEvent.click(opener);
    fireEvent.click(screen.getByRole('button', { name: 'رجوع' }));

    const row = document.querySelector('[data-sheet-row="logout"]') as HTMLElement;
    expect(row).not.toBeNull();
    expect(document.activeElement).toBe(row);
    // Back on the list, the sheet is the strip it started as.
    expect(screen.getByRole('dialog').className).not.toContain('is-full');
  });

  it('gives the focus back to whatever opened the sheet when it closes', () => {
    const opener = document.createElement('button');
    opener.textContent = 'المزيد';
    document.body.appendChild(opener);
    opener.focus();

    const { rerender } = render(<MobileSheet open title="المزيد" groups={groups} onClose={vi.fn()} />);
    rerender(<MobileSheet open={false} title="المزيد" groups={groups} onClose={vi.fn()} />);

    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it('closes on Escape, which is the same way out a keyboard has', () => {
    const onClose = vi.fn();
    render(<MobileSheet open title="المزيد" groups={groups} onClose={onClose} />);

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(onClose).toHaveBeenCalled();
  });
});
