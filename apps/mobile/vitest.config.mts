import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * The app's own test suite: the words it shows and where they come from.
 *
 * It runs on the repository's existing runner (vitest, already installed at the root) rather than a second runner
 * inside apps/mobile, so the app gets real coverage without a new dependency tree or a library version moving.
 *
 * Two React Native modules are stubbed for the run, not mocked away: `react-native` only supplies `Platform` to
 * storage.ts (the app's store falls back to localStorage on web, which is what these tests exercise), and
 * `expo-secure-store` is the native side of that same store. Everything else under test is the shipped code.
 */
const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const stub = (name: string) => here(`./test/stubs/${name}`);

export default defineConfig({
  // The app's own directory: `include`, the aliases and the coverage folder are all relative to it, wherever the
  // runner is started from (the repository root in CI).
  root: here('.'),
  // api.ts reads React Native's `__DEV__` at import time; a test run is never a development build.
  define: { __DEV__: 'false' },
  resolve: {
    alias: { 'react-native': stub('react-native.ts'), 'expo-secure-store': stub('expo-secure-store.ts') },
  },
  test: {
    environment: 'jsdom',
    include: ['test/**/*.test.{ts,tsx}'],
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      reporter: ['lcov', 'text-summary'],
      reportsDirectory: './coverage',
      // Every source file, so a module is measured from the day it lands. The list this replaced named four files, and
      // a new one (src/ratings.ts) sat outside it: it had a test and still counted as uncovered, and the quality gate
      // failed on a number that was not true. A file that is not tested now shows as untested, which is the honest
      // reading. Type declarations are the only exclusion: they have no lines to run.
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.d.ts'],
    },
  },
});
