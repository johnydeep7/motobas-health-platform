// Runs the API contract collection (Bruno) end to end against a throwaway database.
//
//   DATABASE_URL=postgresql://motobas:motobas@127.0.0.1:55432/motobas?schema=public \
//     node quality/api-contract/run.mjs
//
// It boots the built API, writes the fixtures, runs every request in quality/api-contract/motobas, and stops the
// API. The two passwords are generated here and never leave the process: they are handed to Bruno with --env-var,
// so the repository holds no secret and the collection can run anywhere a database can.
//
// CI uses the same script; see .github/workflows/api-contract.yml.
//
// Environment (all optional):
//   API_PORT      port the API listens on (default 4210)
//   BRU_BIN       Bruno CLI command (default `npx --yes @usebruno/cli@4.4.0`; CI installs it globally and sets `bru`)
//   REPORT_DIR    where the junit report is written (default ./api-contract-report)

import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertThrowawayDatabase, seedFixtures } from './seed.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..', '..');
const collection = path.join(here, 'motobas');
const mainJs = path.join(repoRoot, 'apps', 'api', 'dist', 'main.js');
const clientPath = path.join(repoRoot, 'apps', 'api', 'dist', 'generated', 'prisma', 'client.js');
const port = Number(process.env.API_PORT || 4210);
const baseUrl = `http://127.0.0.1:${port}/api/v1`;
const webOrigin = 'http://localhost:3000';
const reportDir = path.resolve(process.env.REPORT_DIR || path.join(repoRoot, 'api-contract-report'));
const junit = path.join(reportDir, 'bruno-junit.xml');
const BRUNO_VERSION = '4.4.0';

if (!existsSync(mainJs)) {
  console.error('apps/api/dist/main.js is missing. Run `npm run build:api` first.');
  process.exit(1);
}

const databaseUrl = process.env.DATABASE_URL;
assertThrowawayDatabase(databaseUrl);

// One run, one set of credentials, gone when the process exits.
const staffPassword = process.env.STAFF_PASSWORD || `staff-${randomBytes(18).toString('base64url')}`;
const adminPassword = process.env.ADMIN_PASSWORD || `admin-${randomBytes(18).toString('base64url')}`;

const apiEnv = {
  ...process.env,
  DATABASE_URL: databaseUrl,
  API_PORT: String(port),
  NODE_ENV: 'test',
  OTP_REQUIRED: 'false',
  OTP_SECRET: process.env.OTP_SECRET || 'api-contract-only-otp-secret',
  DISABLE_BOOKING_EXPIRY_JOB: 'true',
  // The collection makes a handful of bookings and one login from a single address; the ceilings exist for the
  // public internet, not for a contract run.
  RATE_LIMIT_MULTIPLIER: process.env.RATE_LIMIT_MULTIPLIER || '50',
  MESSAGING_PROVIDER: 'none',
  PUSH_PROVIDER: 'none',
  WEB_ORIGIN: webOrigin,
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForHealth(timeoutMs = 90_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/health`);
      if (response.ok) return;
    } catch {
      // not listening yet
    }
    await sleep(500);
  }
  throw new Error(`the API did not answer ${baseUrl}/health within ${timeoutMs / 1000}s`);
}

function run(command, args, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: 'inherit', ...options });
    child.on('exit', (code, signal) => resolve(signal ? 1 : (code ?? 1)));
    child.on('error', (error) => {
      console.error(`${command} could not start: ${error.message}`);
      resolve(1);
    });
  });
}

const api = spawn(process.execPath, [mainJs], { cwd: path.join(repoRoot, 'apps', 'api'), env: apiEnv, stdio: ['ignore', 'pipe', 'pipe'] });
const apiLog = [];
api.stdout.on('data', (chunk) => apiLog.push(chunk.toString()));
api.stderr.on('data', (chunk) => apiLog.push(chunk.toString()));

let exitCode = 1;
try {
  await waitForHealth();

  const { PrismaClient } = await import(clientPath);
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const { PrismaPg } = require('@prisma/adapter-pg');
  const pg = require('pg');
  const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: databaseUrl, options: '-c timezone=UTC' })) });
  let fixtures;
  try {
    fixtures = await seedFixtures({ prisma, staffPassword, adminPassword });
  } finally {
    await prisma.$disconnect();
  }

  mkdirSync(reportDir, { recursive: true });
  const bruCommand = process.env.BRU_BIN || `npx --yes @usebruno/cli@${BRUNO_VERSION}`;
  const [bruBin, ...bruArgs] = bruCommand.split(' ');
  const args = [
    ...bruArgs,
    'run',
    '.',
    '-r',
    '--env',
    'ci',
    '--env-var',
    `baseUrl=${baseUrl}`,
    '--env-var',
    `webOrigin=${webOrigin}`,
    '--env-var',
    `slotDate=${fixtures.slotDate}`,
    '--env-var',
    `nextSlotDate=${fixtures.nextSlotDate}`,
    '--env-var',
    `linkedListingId=${fixtures.linkedListingId}`,
    '--env-var',
    `staffPassword=${staffPassword}`,
    '--env-var',
    `adminPassword=${adminPassword}`,
    '--reporter-junit',
    junit,
  ];
  console.log(`\nRunning the collection against ${baseUrl} (slots on ${fixtures.slotDate})\n`);
  // Bruno runs a collection from its own root, so the working directory is the collection, not the repository.
  exitCode = await run(bruBin, args, { cwd: collection });
  // A run that never reached a request must not look green: the report is the proof that requests executed.
  const report = existsSync(junit) ? readFileSync(junit, 'utf8') : '';
  const tests = (report.match(/<testcase\b/g) || []).length;
  if (exitCode === 0 && tests === 0) {
    console.error('\nBruno finished without running any request: the junit report has no test cases.');
    exitCode = 1;
  }
  console.log(`\njunit report: ${junit} (${tests} requests)`);
} catch (error) {
  console.error(`\nThe contract run could not finish: ${error.message}`);
  const tail = apiLog.join('').split('\n').slice(-25).join('\n');
  if (tail.trim()) console.error(`\nLast lines from the API:\n${tail}`);
} finally {
  api.kill('SIGTERM');
  await sleep(300);
  if (!api.killed) api.kill('SIGKILL');
}

process.exit(exitCode);
