import { defineConfig } from 'vitest/config';

// Unit and render tests for the web app. jsdom by default so a component can be rendered;
// the few pure-logic files that read `window` at import time opt out with a docblock.
export default defineConfig({
  test: {
    environment: 'jsdom',
    setupFiles: ['./test/setup.tsx'],
    include: ['test/**/*.test.{ts,tsx}'],
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      reporter: ['lcov', 'text-summary'],
      reportsDirectory: './coverage',
      include: ['app/**/*.{ts,tsx}', 'middleware.ts'],
      exclude: ['app/**/*.d.ts'],
    },
  },
});
