import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';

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
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
