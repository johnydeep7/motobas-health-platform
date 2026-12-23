// A throwaway PostgreSQL for the integration suite on machines without Docker.
// It is the fallback behind `npm run test:db:up`: scripts/test-db.sh prefers a postgres
// container and only calls this when docker is missing or its daemon is not running.
//
//   node scripts/test-db-embedded.mjs up     start it in the background and wait for it
//   node scripts/test-db-embedded.mjs down   stop it and delete its data directory
//   node scripts/test-db-embedded.mjs serve  run it in the foreground (used by `up`)
//
// The cluster lives under the system temp directory, so it never touches the repository
// and never outlives a reboot. Nothing here connects to the live database.
import { spawn } from 'node:child_process';
import { openSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import path from 'node:path';
import os from 'node:os';
import EmbeddedPostgres from 'embedded-postgres';

const PORT = Number(process.env.TEST_DB_PORT || 55432);
const USER = 'motobas';
const PASSWORD = 'motobas';
const DATABASE = 'motobas';
const DATA_DIR = path.join(os.tmpdir(), 'motobas-test-db');
const PID_FILE = path.join(os.tmpdir(), 'motobas-test-db.pid');
const LOG_FILE = path.join(os.tmpdir(), 'motobas-test-db.log');

const cluster = () => new EmbeddedPostgres({ databaseDir: DATA_DIR, user: USER, password: PASSWORD, port: PORT, persistent: true });

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const portOpen = () =>
  new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port: PORT });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });

async function serve() {
  const pg = cluster();
  await pg.initialise();
  await pg.start();
  // The suite reads and writes its own database; create it once, ignore "already exists".
  const client = pg.getPgClient('postgres', '127.0.0.1');
  await client.connect();
  await client.query(`CREATE DATABASE ${DATABASE}`).catch(() => {});
  await client.end();
  console.log(`throwaway postgres ready on 127.0.0.1:${PORT}`);
  const stop = async () => {
    await pg.stop().catch(() => {});
    process.exit(0);
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  setInterval(() => {}, 1 << 30);
}

async function up() {
  if (await portOpen()) {
    console.log(`port ${PORT} is already serving, using it`);
    return;
  }
  const log = openSync(LOG_FILE, 'a');
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), 'serve'], { detached: true, stdio: ['ignore', log, log] });
  child.unref();
  await writeFile(PID_FILE, String(child.pid));
  for (let i = 0; i < 120; i++) {
    if (await portOpen()) {
      console.log(`throwaway postgres started (pid ${child.pid}, log ${LOG_FILE})`);
      return;
    }
    await wait(500);
  }
  console.error(`throwaway postgres did not start; read ${LOG_FILE}`);
  process.exit(1);
}

async function down() {
  let pid = 0;
  try {
    pid = Number(await readFile(PID_FILE, 'utf8'));
  } catch {}
  if (pid) {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {}
    for (let i = 0; i < 40; i++) {
      if (!(await portOpen())) break;
      await wait(250);
    }
    await rm(PID_FILE, { force: true });
  }
  await rm(DATA_DIR, { recursive: true, force: true });
  console.log('throwaway test database removed');
}

const mode = process.argv[2] || 'up';
if (mode === 'serve') await serve();
else if (mode === 'up') await up();
else if (mode === 'down') await down();
else {
  console.error('usage: scripts/test-db-embedded.mjs [up|down|serve]');
  process.exit(2);
}
