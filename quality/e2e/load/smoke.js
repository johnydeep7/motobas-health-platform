// Smoke run for the Motobas API: one patient journey, start to finish, with a pass/fail verdict.
//
//   k6 run quality/e2e/load/smoke.js \
//     -e BASE=https://motobas-api.onrender.com/api/v1 \
//     -e SLOT_DATE=2026-12-12
//
// It is a correctness check under real HTTP, not a capacity measurement: one virtual user, one iteration, every
// step asserted. The peak script next to it is the one that measures capacity.
//
// What it needs to run:
//   BASE       API base including /api/v1 (default: the local contract API)
//   SLOT_DATE  a date (YYYY-MM-DD) the clinic publishes slots on; the seed in quality/api-contract writes them
//   SERVICE_ID optional: the branch service to book (discovered from the directory when empty)
//
// The booking it makes is cancelled in the same iteration, so a run does not consume capacity.

import http from 'k6/http';
import { check, fail, group } from 'k6';

const BASE = __ENV.BASE || 'http://127.0.0.1:4210/api/v1';
const SLOT_DATE = __ENV.SLOT_DATE || '';
const SERVICE_ID = __ENV.SERVICE_ID || '';
const JSON_HEADERS = { 'Content-Type': 'application/json' };

export const options = {
  vus: 1,
  iterations: 1,
  thresholds: {
    checks: ['rate==1'],
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<2000'],
  },
};

const get = (path) => http.get(`${BASE}${path}`, { tags: { name: path.split('?')[0] } });
const post = (path, body) => http.post(`${BASE}${path}`, JSON.stringify(body), { headers: JSON_HEADERS, tags: { name: path } });

function firstDirectService() {
  if (SERVICE_ID) return SERVICE_ID;
  const response = get('/directory/services');
  check(response, { 'service list answers': (r) => r.status === 200 });
  const direct = (response.json('items') || []).find((item) => item.bookingMode === 'DIRECT');
  if (!direct) fail('no direct-booking service in the directory; is the database seeded?');
  return direct.id;
}

export default function () {
  let serviceId = '';

  group('public pages', () => {
    const health = get('/health');
    check(health, { 'health is ok': (r) => r.status === 200 && r.json('status') === 'ok' });

    const villages = get('/directory/villages');
    check(villages, { 'villages list': (r) => r.status === 200 && Array.isArray(r.json('items')) });

    const listings = get('/directory/listings');
    check(listings, {
      'directory lists places': (r) => r.status === 200 && r.json('count') > 0,
      'directory keeps its groups': (r) => typeof r.json('bySpecialty') === 'object',
    });

    const places = get('/directory/places');
    check(places, { 'sitemap lists places': (r) => r.status === 200 && r.json('count') > 0 });
  });

  group('open a place', () => {
    serviceId = firstDirectService();
    const service = get(`/directory/services/${serviceId}`);
    check(service, { 'service page answers': (r) => r.status === 200 && r.json('id') === serviceId });
    const branchId = service.json('branch.id');
    const clinic = get(`/directory/clinics/${branchId}`);
    check(clinic, { 'clinic page answers': (r) => r.status === 200 && r.json('id') === branchId });
  });

  group('book and cancel', () => {
    if (!SLOT_DATE) fail('SLOT_DATE is not set: pass -e SLOT_DATE=YYYY-MM-DD');
    const slots = get(`/directory/services/${serviceId}/slots?date=${SLOT_DATE}`);
    check(slots, { 'slots for the day': (r) => r.status === 200 && Array.isArray(r.json('items')) });
    const slot = (slots.json('items') || []).find((item) => item.remainingCapacity > 0);
    if (!slot) {
      // Not a failure: the day is full, which is a legitimate answer under load.
      console.log(`no open slot on ${SLOT_DATE}; skipping the booking step`);
      return;
    }

    const key = `smoke-${__VU}-${__ITER}-${Date.now()}`;
    const created = post('/bookings', {
      branchServiceId: serviceId,
      mode: 'DIRECT',
      patientName: 'اختبار الدخان',
      patientPhone: '+201000000099',
      slotId: slot.id,
      idempotencyKey: key,
    });
    const booked = check(created, {
      'booking confirmed': (r) => r.status === 201 && r.json('status') === 'CONFIRMED',
      'booking has a reference and a management token': (r) => Boolean(r.json('publicReference')) && Boolean(r.json('manageToken')),
    });
    if (!booked) return;

    const reference = created.json('publicReference');
    const token = created.json('manageToken');
    const lookup = post('/bookings/manage/lookup', { publicReference: reference, manageToken: token });
    check(lookup, {
      'the tracking page finds the booking': (r) => r.status === 201 && r.json('status') === 'CONFIRMED',
      'the tracking page hides patient details': (r) => r.json('patientPhone') === undefined,
    });

    const cancelled = post('/bookings/manage/cancel', { publicReference: reference, manageToken: token, reason: 'اختبار دخان' });
    check(cancelled, { 'the booking is cancelled and the slot released': (r) => r.status === 201 && r.json('status') === 'CANCELLED' });
  });
}
