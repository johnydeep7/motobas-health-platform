// Merge the k6 raw output of every shard into one row per concurrency step.
// Each shard runs on its own GitHub Actions runner, so the pool of samples spans several source addresses: the
// per-address rate limit shows up as that shard's 429s, while the pooled latency and the first 5xx describe the server.
//
// Usage: node aggregate.mjs <dir-with-raw-json>   (files named step-<N>-shard-<S>.json, k6 --out json format)
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2] || '.';
const files = readdirSync(dir).filter((f) => /^step-\d+-shard-\d+\.json$/.test(f)).sort();

function pct(sorted, p) {
  if (!sorted.length) return 0;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[i];
}

const steps = new Map();
for (const f of files) {
  const m = f.match(/^step-(\d+)-shard-(\d+)\.json$/);
  const step = Number(m[1]);
  const shard = Number(m[2]);
  if (!steps.has(step)) steps.set(step, new Map());
  const bucket = { durations: [], failed: [], r429: [], r5xx: [], times: [], vus: 0, created: 0, cancelled: 0, booking: [], byName: new Map(), first5xx: null };
  const text = readFileSync(join(dir, f), 'utf8');
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    let row;
    try { row = JSON.parse(line); } catch { continue; }
    if (row.type !== 'Point') continue;
    const metric = row.metric;
    const v = row.data.value;
    const tags = row.data.tags || {};
    const t = Date.parse(row.data.time);
    if (metric === 'http_req_duration') {
      bucket.durations.push(v);
      bucket.times.push(t);
      const name = tags.name || tags.url || 'other';
      if (!bucket.byName.has(name)) bucket.byName.set(name, []);
      bucket.byName.get(name).push(v);
    } else if (metric === 'http_req_failed') bucket.failed.push(v);
    else if (metric === 'status_429') bucket.r429.push(v);
    else if (metric === 'status_5xx') { bucket.r5xx.push(v); if (v === 1 && bucket.first5xx === null) bucket.first5xx = row.data.time; }
    else if (metric === 'vus') bucket.vus = Math.max(bucket.vus, v);
    else if (metric === 'bookings_created') bucket.created += v;
    else if (metric === 'bookings_cancelled') bucket.cancelled += v;
    else if (metric === 'booking_latency') bucket.booking.push(v);
  }
  steps.get(step).set(shard, bucket);
}

const sum = (a) => a.reduce((x, y) => x + y, 0);
const rate = (a) => (a.length ? sum(a) / a.length : 0);
const rows = [];
for (const step of [...steps.keys()].sort((a, b) => a - b)) {
  const shards = [...steps.get(step).values()];
  const durations = shards.flatMap((s) => s.durations).sort((a, b) => a - b);
  const times = shards.flatMap((s) => s.times);
  const span = times.length ? (Math.max(...times) - Math.min(...times)) / 1000 : 0;
  const failed = shards.flatMap((s) => s.failed);
  const r429 = shards.flatMap((s) => s.r429);
  const r5xx = shards.flatMap((s) => s.r5xx);
  const first5xx = shards.map((s) => s.first5xx).filter(Boolean).sort()[0] || null;
  const perName = new Map();
  for (const s of shards) for (const [name, arr] of s.byName) {
    if (!perName.has(name)) perName.set(name, []);
    perName.get(name).push(...arr);
  }
  rows.push({
    step,
    clients: sum(shards.map((s) => s.vus)),
    shards: shards.length,
    requests: durations.length,
    throughput: span > 0 ? durations.length / span : 0,
    median: pct(durations, 50),
    p95: pct(durations, 95),
    p99: pct(durations, 99),
    max: durations.length ? durations[durations.length - 1] : 0,
    errorRate: rate(failed),
    rate429: rate(r429),
    rate5xx: rate(r5xx),
    first5xx,
    bookingsCreated: sum(shards.map((s) => s.created)),
    bookingsCancelled: sum(shards.map((s) => s.cancelled)),
    bookingP95: pct(shards.flatMap((s) => s.booking).sort((a, b) => a - b), 95),
    perPhase: [...perName.entries()].map(([name, arr]) => {
      const sorted = arr.sort((a, b) => a - b);
      return { name, requests: arr.length, median: pct(sorted, 50), p95: pct(sorted, 95), p99: pct(sorted, 99) };
    }).sort((a, b) => a.name.localeCompare(b.name)),
  });
}

const ms = (v) => `${Math.round(v)}ms`;
const pctS = (v) => `${(v * 100).toFixed(1)}%`;
let md = '| clients | shards | requests | throughput | median | p95 | p99 | max | error rate | of which 429 | of which 5xx | first 5xx |\n';
md += '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n';
for (const r of rows) {
  md += `| ${r.clients} | ${r.shards} | ${r.requests} | ${r.throughput.toFixed(1)}/s | ${ms(r.median)} | ${ms(r.p95)} | ${ms(r.p99)} | ${ms(r.max)} | ${pctS(r.errorRate)} | ${pctS(r.rate429)} | ${pctS(r.rate5xx)} | ${r.first5xx ?? 'none'} |\n`;
}
md += '\nPer phase, p95 by step:\n\n| phase | ' + rows.map((r) => `${r.clients} clients`).join(' | ') + ' |\n| --- |' + rows.map(() => ' --- |').join('') + '\n';
const names = [...new Set(rows.flatMap((r) => r.perPhase.map((p) => p.name)))].sort();
for (const name of names) {
  md += `| ${name} | ` + rows.map((r) => {
    const p = r.perPhase.find((x) => x.name === name);
    return p ? `${ms(p.p95)} (${p.requests})` : '-';
  }).join(' | ') + ' |\n';
}
md += '\nBookings: ' + rows.map((r) => `${r.clients} clients: ${r.bookingsCreated} created, ${r.bookingsCancelled} cancelled, booking p95 ${ms(r.bookingP95)}`).join('; ') + '\n';

writeFileSync(join(dir, 'aggregate.md'), md);
writeFileSync(join(dir, 'aggregate.json'), JSON.stringify({ rows }, null, 1));
console.log(md);
