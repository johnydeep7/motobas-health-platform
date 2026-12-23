// Adds up the shards of the many-address capacity run into one table.
//
//   node quality/e2e/load/aggregate.mjs merged
//
// `merged` holds the `--out json` files the shards wrote, named step-<n>-shard-<s>.json (the workflow copies them
// into one directory). Each line of those files is one k6 sample, so this reads them once and keeps four numbers per
// step: requests, requests per second, the 95th percentile of the response time, and how many were refused.
//
// A 429 is the API's per-address limiter doing its job inside one shard, not a broken server. The table keeps those
// apart from real failures, because a shard's 429s and the server's capacity are different facts.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const dir = process.argv[2] || 'merged';
const files = readdirSync(dir).filter((name) => name.endsWith('.json'));
if (!files.length) {
  console.error(`no k6 json output in ${dir}`);
  process.exit(1);
}

const steps = new Map(); // step -> aggregate

function bucket(step) {
  if (!steps.has(step))
    steps.set(step, {
      requests: 0,
      failed: 0,
      refused: 0,
      durations: [],
      first: Infinity,
      last: -Infinity,
      bookings: 0,
      shards: new Set(),
    });
  return steps.get(step);
}

for (const file of files) {
  const match = /step-(\d+)-shard-(\d+)/.exec(file);
  const step = match ? Number(match[1]) : 0;
  const shard = match ? Number(match[2]) : 0;
  const entry = bucket(step);
  entry.shards.add(shard);

  for (const line of readFileSync(path.join(dir, file), 'utf8').split('\n')) {
    if (!line.trim()) continue;
    let sample;
    try {
      sample = JSON.parse(line);
    } catch {
      continue; // a truncated last line from a killed shard
    }
    if (sample.type !== 'Point' || !sample.data) continue;
    const value = Number(sample.data.value) || 0;
    const time = Date.parse(sample.data.time);
    const status = sample.data.tags?.status;

    if (sample.metric === 'http_reqs') {
      entry.requests += 1;
      if (Number.isFinite(time)) {
        entry.first = Math.min(entry.first, time);
        entry.last = Math.max(entry.last, time);
      }
      if (String(status) === '429') entry.refused += 1;
    } else if (sample.metric === 'http_req_duration') {
      entry.durations.push(value);
    } else if (sample.metric === 'http_req_failed' && value === 1) {
      entry.failed += 1;
    } else if (sample.metric === 'bookings_created') {
      entry.bookings += value;
    }
  }
}

const percentile = (values, p) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
};
const round = (value, digits = 0) => Number(value.toFixed(digits));

const rows = [...steps.entries()]
  .sort((a, b) => a[0] - b[0])
  .map(([step, entry]) => {
    const seconds = Math.max(0.001, (entry.last - entry.first) / 1000);
    return {
      step,
      shards: entry.shards.size,
      requests: entry.requests,
      rps: round(entry.requests / seconds, 1),
      p95: round(percentile(entry.durations, 95)),
      failed: round((entry.failed / Math.max(1, entry.requests)) * 100, 1),
      refused: entry.refused,
      bookings: entry.bookings,
    };
  });

const lines = [
  '## Many-address capacity run',
  '',
  'Each step adds concurrency on every shard at once. Requests and requests per second are the sum across shards;',
  'p95 is the 95th percentile over every sample in the step. `refused` counts 429s, which is the per-address limiter',
  'inside one shard, not a server failure. Read the row where `refused` starts climbing as the point where the',
  'free host, not the application, became the limit.',
  '',
  '| step | shards | requests | req/s | p95 (ms) | failed % | refused (429) | bookings |',
  '|---:|---:|---:|---:|---:|---:|---:|---:|',
  ...rows.map(
    (row) =>
      `| ${row.step} | ${row.shards} | ${row.requests} | ${row.rps} | ${row.p95} | ${row.failed} | ${row.refused} | ${row.bookings} |`,
  ),
  '',
];

const out = path.join(dir, 'aggregate.md');
writeFileSync(out, lines.join('\n'));
process.stdout.write(`${lines.join('\n')}\n`);
console.log(`\nwritten to ${out}`);
