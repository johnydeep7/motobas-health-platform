// One shard of a many-address capacity run. Each GitHub Actions job runs this with its own source address, so the
// per-address rate limit of the API cannot mask the server's own capacity: the aggregate across shards is the real
// measurement, and a single shard's 429s are the guard working.
//
// One run walks a list of concurrency steps. Each step holds one level long enough to mean something, then pauses so
// one step does not poison the next. Writes are real bookings through the same challenge the booking page solves, and
// every booking is cancelled by the same iteration that created it.
import http from 'k6/http';
import { check, sleep } from 'k6';
import crypto from 'k6/crypto';
import { Counter, Rate, Trend } from 'k6/metrics';

const BASE = __ENV.BASE || 'https://motobas-api.onrender.com/api/v1';
const MONA = __ENV.MONA || '26a4a98e-5a98-4abf-a40e-a2ed878a6e06';
const SERVICE = __ENV.SERVICE || '50db32b3-b6bc-46f1-ba21-0148dd1a93c4';
const SHARD = Number(__ENV.SHARD || 0);
const PHONE = __ENV.PHONE || '+201000000777';
const NAME = 'حمل تجربة السعة';
const WRITE_EVERY = Number(__ENV.WRITE_EVERY || 8); // one booking every N seconds in this shard, 0 disables writes

const VUS = Number(__ENV.VUS || 5);
const HOLD = __ENV.HOLD || '40s';
const RAMP = __ENV.RAMP || '8s';

const rate429 = new Rate('status_429');
const rate5xx = new Rate('status_5xx');
const rateTimeout = new Rate('client_timeout');
const bookingsMade = new Counter('bookings_created');
const bookingsCancelled = new Counter('bookings_cancelled');
const bookingLatency = new Trend('booking_latency', true);

const scenarios = {
  patients: {
    executor: 'ramping-vus',
    exec: 'patientRead',
    startVUs: 0,
    stages: [{ duration: RAMP, target: VUS }, { duration: HOLD, target: VUS }],
    gracefulRampDown: '5s',
  },
};
if (WRITE_EVERY > 0) {
  scenarios.bookings = {
    executor: 'constant-arrival-rate',
    exec: 'patientBook',
    rate: 1,
    timeUnit: `${WRITE_EVERY}s`,
    duration: HOLD,
    preAllocatedVUs: 3,
    maxVUs: 6,
  };
}

export const options = {
  scenarios,
  thresholds: {
    // A step that starts failing stops itself instead of running away.
    http_req_failed: [{ threshold: 'rate<0.40', abortOnFail: true, delayAbortEval: '20s' }],
    'http_req_duration{expected_response:true}': [{ threshold: 'p(95)<15000', abortOnFail: true, delayAbortEval: '20s' }],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

const paths = [
  { name: 'health', url: `${BASE}/health` },
  { name: 'listings', url: `${BASE}/directory/listings` },
  { name: 'places', url: `${BASE}/directory/places` },
  { name: 'services', url: `${BASE}/directory/services` },
  { name: 'clinic', url: `${BASE}/directory/clinics/${MONA}` },
  { name: 'search', url: `${BASE}/directory/listings?q=%D8%A3%D8%B3%D9%86%D8%A7%D9%86` },
];

function note(res) {
  rate429.add(res.status === 429);
  rate5xx.add(res.status >= 500);
  rateTimeout.add(res.status === 0 || res.error_code >= 1050);
}

export function patientRead() {
  const day = 3 + ((__VU + SHARD) % 7);
  const date = new Date(Date.now() + day * 86400_000).toISOString().slice(0, 10);
  for (const p of paths) {
    const res = http.get(p.url, { tags: { name: p.name }, timeout: '25s' });
    note(res);
    check(res, { 'not 5xx': (r) => r.status < 500 });
  }
  const slots = http.get(`${BASE}/directory/services/${SERVICE}/slots?date=${date}`, { tags: { name: 'slots' }, timeout: '25s' });
  note(slots);
  sleep(0.4 + Math.random() * 0.6);
}

/** Leading zero bits of a byte array: the same test the API does on the sha256 of "<token>.<n>". */
function leadingZeroBits(buf) {
  let bits = 0;
  for (let i = 0; i < buf.length; i++) {
    const b = buf[i];
    if (b === 0) { bits += 8; continue; }
    for (let k = 7; k >= 0; k--) { if ((b >> k) & 1) return bits; bits++; }
    return bits;
  }
  return bits;
}

function solve(token, difficulty) {
  for (let n = 0; n < 5000000; n++) {
    const d = crypto.sha256(`${token}.${n}`, 'binary');
    if (leadingZeroBits(new Uint8Array(d)) >= difficulty) return String(n);
  }
  return null;
}

export function patientBook() {
  const day = 3 + Math.floor(Math.random() * 8);
  const date = new Date(Date.now() + day * 86400_000).toISOString().slice(0, 10);
  const slots = http.get(`${BASE}/directory/services/${SERVICE}/slots?date=${date}`, { tags: { name: 'slots_write' }, timeout: '25s' });
  note(slots);
  if (slots.status !== 200) { sleep(1); return; }
  const free = (slots.json('items') || []).filter((i) => (i.remainingCapacity ?? 1) > 0);
  if (!free.length) { sleep(1); return; }
  const slot = free[Math.floor(Math.random() * free.length)];

  const ch = http.get(`${BASE}/bookings/challenge`, { tags: { name: 'challenge' }, timeout: '25s' });
  note(ch);
  if (ch.status !== 200) { sleep(1); return; }
  const token = ch.json('token');
  const solution = solve(token, ch.json('difficulty'));
  if (!solution) { sleep(1); return; }

  const body = JSON.stringify({
    branchServiceId: SERVICE, mode: 'DIRECT', patientName: NAME, patientPhone: PHONE,
    slotId: slot.id, paymentMethod: 'CASH_AT_CLINIC',
    idempotencyKey: `cap-${SHARD}-${__VU}-${__ITER}-${Date.now()}`,
  });
  const created = http.post(`${BASE}/bookings`, body, {
    headers: { 'content-type': 'application/json', 'x-motobas-challenge': token, 'x-motobas-solution': solution },
    tags: { name: 'create_booking' }, timeout: '30s',
  });
  note(created);
  bookingLatency.add(created.timings.duration);
  check(created, { 'booking answered': (r) => r.status === 201 || r.status === 200 || r.status === 409 || r.status === 429 });
  const ref = created.json('publicReference');
  const manageToken = created.json('manageToken');
  if (!ref || !manageToken) { sleep(1); return; }
  bookingsMade.add(1);

  const cancel = http.post(`${BASE}/bookings/manage/cancel`,
    JSON.stringify({ publicReference: ref, manageToken, reason: 'حمل تجربة السعة' }),
    { headers: { 'content-type': 'application/json' }, tags: { name: 'cancel_booking' }, timeout: '30s' });
  note(cancel);
  check(cancel, { 'cancelled': (r) => r.status === 200 || r.status === 201 });
  if (cancel.status === 200 || cancel.status === 201) bookingsCancelled.add(1);
  sleep(0.2);
}
