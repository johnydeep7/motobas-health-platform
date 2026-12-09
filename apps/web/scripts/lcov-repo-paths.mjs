// Vitest writes the lcov report with paths relative to apps/web ("SF:app/page.tsx"), while SonarQube
// reads them relative to the repository root. Rewrite them once so the coverage lands on the real files
// instead of being silently dropped. Safe to run more than once.
import { readFileSync, writeFileSync } from 'node:fs';

const file = new URL('../coverage/lcov.info', import.meta.url);
const before = readFileSync(file, 'utf8');
const after = before.replace(/^SF:(?!apps\/web\/)/gm, 'SF:apps/web/');
if (after !== before) writeFileSync(file, after);
