#!/usr/bin/env node
// Fails when a stylesheet's braces do not balance.
//
// Why this exists: on 2026-12-28 a `@media (prefers-reduced-motion: reduce)` block in apps/web/app/components.css was
// never closed. Everything after it - the visit form, the tooth map, the mode warning, every report rule - sat inside
// a media query only a visitor who asked for reduced motion would match, so most visitors got none of those styles.
// Every check was green, because nothing looked at the shape of the file: ESLint reads TypeScript, Prettier formats,
// and the suites read behaviour. The page still rendered, so no test could see it.
//
// It counts braces and nothing else, ignoring what is inside comments and strings, and it names the line where the
// block that never closed was opened. One rule, one message: a failure here is a broken file, not a style opinion.
//
// Usage: node scripts/check-css-balance.mjs [file or directory ...]   (default: the repository root)
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const ROOT = resolve('.');
const SKIP = new Set([
  'node_modules',
  '.git',
  '.next',
  '.turbo',
  'dist',
  'build',
  'out',
  'coverage',
  'playwright-report',
  'test-results',
  'generated',
]);

function stylesheets(dir, found = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') && entry.name !== '.') continue;
    if (SKIP.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) stylesheets(full, found);
    else if (entry.isFile() && entry.name.endsWith('.css')) found.push(full);
  }
  return found;
}

// open lines: the line each unclosed "{" was opened on. problems: [{ line, text }] for stray "}".
function inspect(source) {
  const open = [];
  const problems = [];
  let line = 1;
  let quote = '';
  let comment = false;

  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    const next = source[i + 1];

    if (ch === '\n') line++;
    if (comment) {
      if (ch === '*' && next === '/') {
        comment = false;
        i++;
      }
      continue;
    }
    if (quote) {
      if (ch === '\\') i++;
      else if (ch === quote) quote = '';
      continue;
    }
    if (ch === '/' && next === '*') {
      comment = true;
      i++;
      continue;
    }
    // Outside a comment, a quote can only be the start of a string in CSS: selectors and values carry no bare quote.
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    // url(...) may be written without quotes and a data: URI can carry braces: skip the whole call.
    if ((ch === 'u' || ch === 'U') && source.slice(i, i + 4).toLowerCase() === 'url(') {
      let depth = 0;
      for (i += 3; i < source.length; i++) {
        if (source[i] === '\n') line++;
        if (source[i] === '(') depth++;
        else if (source[i] === ')') {
          depth--;
          if (depth === 0) break;
        }
      }
      continue;
    }
    if (ch === '{') open.push(line);
    else if (ch === '}') {
      if (open.length === 0) problems.push({ line, text: 'closes a block that was never opened' });
      else open.pop();
    }
  }
  return { open, problems };
}

const targets = process.argv.length > 2 ? process.argv.slice(2).map((p) => resolve(p)) : [ROOT];
const files = [];
for (const target of targets) {
  const stats = statSync(target, { throwIfNoEntry: false });
  if (!stats) {
    console.error(`not found: ${target}`);
    process.exit(2);
  }
  if (stats.isDirectory()) files.push(...stylesheets(target));
  else files.push(target);
}

let broken = 0;
for (const file of files) {
  const { open, problems } = inspect(readFileSync(file, 'utf8'));
  const name = relative(ROOT, file) || file;
  for (const problem of problems) {
    console.error(`${name}:${problem.line}  stray "}" ${problem.text}`);
    broken++;
  }
  for (const line of open) {
    console.error(`${name}:${line}  "{" opened here is never closed`);
    broken++;
  }
}

if (broken > 0) {
  console.error(`\nCSS braces do not balance: ${broken} problem(s) in ${files.length} file(s).`);
  process.exit(1);
}
console.log(`CSS braces balance in ${files.length} stylesheet(s).`);
