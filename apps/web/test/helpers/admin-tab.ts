import { within } from '@testing-library/react';

/**
 * Queries for the admin panel's content, scoped to the section that is on screen.
 *
 * The panel keeps a section it has already opened on the page, hidden, so that coming back to it does not read its
 * rows again. That means the same words can be in the document twice: the clinic name in «المنشآت» and again in
 * «المدفوعات», the branch name in the tree and again in a table. A plain `screen.getByText('عيادة النور')` then finds
 * two elements and fails with «Found multiple elements».
 *
 * So a test that opens a section and then reads it uses these instead of `screen`:
 *
 *   const panel = visiblePanel();            // the section on screen
 *   expect(panel.getByText('عيادة النور')).toBeInTheDocument();
 *   expect(inVisiblePanel().getByLabelText('اسم الطبيب')).toBeInTheDocument();
 *
 * `screen` stays right for everything that is not inside a section: the section nav, the banners above the panel, the
 * login form, the logout button.
 *
 * A kept section is `hidden`, `aria-hidden` and `inert`, so role queries already skip it; only the text and label
 * queries need this.
 */
export function visiblePanel(): HTMLElement {
  const panels = Array.from(document.querySelectorAll<HTMLElement>('[data-admin-panel="shown"]'));
  if (panels.length !== 1) {
    throw new Error(`expected exactly one section on screen, found ${panels.length}`);
  }
  return panels[0];
}

/** The same thing as `within(visiblePanel())`, for the tests that read a section and nothing else. */
export function inVisiblePanel() {
  return within(visiblePanel());
}

/** Every section kept on the page, on screen or hidden: for the tests that are about what the panel keeps. */
export function keptPanels(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-admin-panel]'));
}
