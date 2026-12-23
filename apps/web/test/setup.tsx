import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { forgetReads } from '../app/admin/manage/reads';
import { clearMemo } from '../app/_lib/ttl-cache';

// jsdom keeps one address for the whole file, so a section opened in one test (#places) would still be in the address
// when the next test renders the panel. A real page load starts from its own address; each test starts from a clean one.
beforeEach(() => {
  if (typeof window !== 'undefined') window.history.replaceState(null, '', '/');
});

// jsdom's window.scrollTo only throws "Not implemented", and the panel scrolls itself to the section it opened, so it
// is replaced with a stub that records the call.
if (typeof window !== 'undefined') window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;

// jsdom has no ResizeObserver, and the Radix popover measures its anchor with one before it places the calendar.
if (typeof globalThis.ResizeObserver !== 'function') {
  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
}
if (typeof Element !== 'undefined' && typeof Element.prototype.scrollIntoView !== 'function') {
  Element.prototype.scrollIntoView = vi.fn();
}

// React 19 asks the environment to say when it is safe to flush updates.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom ships getRandomValues but not always randomUUID; the booking page mints an idempotency key with it.
if (typeof globalThis.crypto?.randomUUID !== 'function') {
  Object.defineProperty(globalThis.crypto, 'randomUUID', {
    value: () => '00000000-0000-4000-8000-000000000000',
    configurable: true,
  });
}

// Next's router and font loader need a running server. The app only uses the router for navigation,
// so a tiny stand-in that records calls is enough for a render test.
vi.mock('next/navigation', async () => {
  const { nav } = await import('./helpers/nav');
  return {
    usePathname: () => nav.pathname,
    useRouter: () => ({ replace: nav.replace, push: nav.push, refresh: nav.refresh, back: vi.fn(), forward: vi.fn(), prefetch: vi.fn() }),
    useSearchParams: () => nav.searchParams,
    useParams: () => ({}),
    redirect: vi.fn(),
    notFound: vi.fn(),
  };
});

vi.mock('next/script', () => ({
  default: ({ children, ...props }: { children?: React.ReactNode }) => <script {...props}>{children}</script>,
}));

vi.mock('next/font/google', () => ({
  Cairo: () => ({ variable: '--font-cairo', className: 'font-cairo', style: { fontFamily: 'Cairo' } }),
}));

// The site self-hosts Cairo (the Google CSS build spreads Arabic-Indic digits apart), so the loader is next/font/local.
vi.mock('next/font/local', () => ({
  default: () => ({ variable: '--font-cairo', className: 'font-cairo', style: { fontFamily: 'Cairo' } }),
}));

afterEach(() => {
  cleanup();
  // The panel keeps its reads in one place per module, and that outlives the tests in a file: a section opened in one
  // test would otherwise be served the rows another test stubbed. Every test starts with nothing kept.
  forgetReads();
  // The public pages keep their near-static reads for a minute in the process, and a test file is one process: without
  // this, the second test would be answered with the switches and the contact details the first one stubbed.
  clearMemo();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
