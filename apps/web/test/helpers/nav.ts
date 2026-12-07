import { vi } from 'vitest';

/** Stand-in for Next's router, wired up in test/setup.ts. Reset it between tests. */
export const nav = {
  pathname: '/',
  searchParams: new URLSearchParams(),
  replace: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
};

export function resetNav(): void {
  nav.pathname = '/';
  nav.searchParams = new URLSearchParams();
  nav.replace.mockClear();
  nav.push.mockClear();
  nav.refresh.mockClear();
}
