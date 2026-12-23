// One shard of the many-address capacity run: a staircase of concurrency, reads with a booking every WRITE_EVERY
// seconds, for .github/workflows/load-fanout.yml.
//
//   k6 run -e VUS=5 -e HOLD=40s -e WRITE_EVERY=8 -e SHARD=0 \
//     -e BASE=https://motobas-web.onrender.com/api/v1 \
//     --out json=out/step-0-shard-0.json quality/e2e/load/staircase.js
//
// One shard measures one source address, and the API rate-limits per address: a shard that sees 429s has measured the
// guard, not the server. The workflow runs eight shards on eight runners and adds them up, which is why the aggregate
// is the server measurement. aggregate.mjs reads the json output this script writes.
//
// Every booking is cancelled in the same iteration, so a run leaves no capacity behind. The abort thresholds stop a
// step that has gone wrong instead of letting it run to the end.

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';

const BASE = __ENV.BASE || 'http://127.0.0.1:4210/api/v1';
const VUS = Number(__ENV.VUS || 1);
const HOLD = __ENV.HOLD || '40s';
const WRITE_EVERY = Number(__ENV.WRITE_EVERY || 0); // seconds between bookings in one shard; 0 disables writes
const SHARD = __ENV.SHARD || '0';
const SLOT_DATE = __ENV.SLOT_DATE || '';
const JSON_HEADERS = { 'Content-Type': 'application/json' };

const bookings = new Counter('bookings_created');

export const options = {
  scenarios: {
    staircase: {
      executor: 'constant-vus',
      vus: VUS,
      duration: HOLD,
    },
  },
  thresholds: {
    // A step that fails badly is stopped; the samples it did produce are kept by the workflow.
    http_req_failed: [{ threshold: 'rate<0.5', abortOnFail: true, delayAbortEval: '10s' }],
  },
  tags: { shard: SHARD },
};

const pick = (items) => (items && items.length ? items[Math.floor(Math.random() * items.length)] : null);
const READ_PATHS = ['/directory/listings', '/directory/villages', '/directory/places', '/directory/services', '/directory/areas'];

export default function () {
  const path = pick(READ_PATHS);
  const read = http.get(`${BASE}${path}`, { tags: { name: path, shard: SHARD } });
  check(read, { [`read ${path}`]: (r) => r.status === 200 || r.status === 429 });

  if (WRITE_EVERY > 0 && Math.random() < 1 / (WRITE_EVERY * Math.max(1, VUS))) {
    const services = http.get(`${BASE}/directory/services`, { tags: { name: '/directory/services', shard: SHARD } });
    const service = (services.json('items') || []).find((item) => item.bookingMode === 'DIRECT');
    if (service && SLOT_DATE) {
      const slots = http.get(`${BASE}/directory/services/${service.id}/slots?date=${SLOT_DATE}`, {
        tags: { name: '/directory/services/:id/slots', shard: SHARD },
      });
      const slot = pick((slots.json('items') || []).filter((item) => item.remainingCapacity > 0));
      if (slot) {
        const created = http.post(
          `${BASE}/bookings`,
          JSON.stringify({
            branchServiceId: service.id,
            mode: 'DIRECT',
            patientName: 'حمل السعة',
            patientPhone: `+2010${String(Math.floor(10000000 + Math.random() * 89999999))}`,
            slotId: slot.id,
            idempotencyKey: `stair-${SHARD}-${__VU}-${__ITER}-${Date.now()}`,
          }),
          { headers: JSON_HEADERS, tags: { name: '/bookings', shard: SHARD } },
        );
        // 409 is a slot another visitor took: the right answer, and it consumes no capacity.
        check(created, { 'booking answered': (r) => r.status === 201 || r.status === 409 || r.status === 429 });
        if (created.status === 201) {
          bookings.add(1);
          http.post(
            `${BASE}/bookings/manage/cancel`,
            JSON.stringify({
              publicReference: created.json('publicReference'),
              manageToken: created.json('manageToken'),
              reason: 'حمل سعة',
            }),
            { headers: JSON_HEADERS, tags: { name: '/bookings/manage/cancel', shard: SHARD } },
          );
        }
      }
    }
  }

  sleep(Math.random() * 1.5 + 0.2);
}
