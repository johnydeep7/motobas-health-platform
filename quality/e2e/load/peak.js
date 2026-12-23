// A realistic busy evening for Motubas: the whole town browsing the directory and a few of them booking.
//
//   k6 run quality/e2e/load/peak.js \
//     -e BASE=https://motobas-web.onrender.com/api/v1 \
//     -e SLOT_DATE=2026-12-12 \
//     -e HOLD=5m
//
// Read the numbers as a measurement of the free Render host, not of the application. The free instance saturates
// around 22 requests per second whatever the code does, so a run that reaches that ceiling has measured the plan,
// not the software's own limit. quality/e2e/load/README.md says the same in one paragraph, and
// docs/API-CONTRACT-AND-LOAD-TESTING.md explains what each script is for.
//
// The shape below is deliberate for a small town:
//   browse      3 visitors a second moving between the directory, the home filters and the sitemap
//   open_place  2 visitors a second opening one place page
//   book        one booking every 30 seconds, cancelled straight away so the run does not eat the day's slots
//
// The API rate-limits per source address (the directory allows 240 requests a minute per path, bookings 60 per 15
// minutes), so a single runner measures the guard as well as the host. Raise the totals by running the same script
// from more than one machine, which is what .github/workflows/load-fanout.yml does; the aggregate of those runs is
// the server measurement.

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';

const BASE = __ENV.BASE || 'http://127.0.0.1:4210/api/v1';
const SLOT_DATE = __ENV.SLOT_DATE || '';
const HOLD = __ENV.HOLD || '5m';
const JSON_HEADERS = { 'Content-Type': 'application/json' };

const bookingRate = new Rate('booking_succeeded');
const bookingDuration = new Trend('booking_duration', true);

export const options = {
  scenarios: {
    browse: {
      executor: 'constant-arrival-rate',
      exec: 'browse',
      rate: 3,
      timeUnit: '1s',
      duration: HOLD,
      preAllocatedVUs: 10,
      maxVUs: 40,
      tags: { scenario: 'browse' },
    },
    open_place: {
      executor: 'constant-arrival-rate',
      exec: 'openPlace',
      rate: 2,
      timeUnit: '1s',
      duration: HOLD,
      preAllocatedVUs: 10,
      maxVUs: 40,
      tags: { scenario: 'open_place' },
    },
    book: {
      executor: 'constant-arrival-rate',
      exec: 'book',
      rate: 1,
      timeUnit: '30s',
      duration: HOLD,
      preAllocatedVUs: 2,
      maxVUs: 6,
      tags: { scenario: 'book' },
    },
  },
  thresholds: {
    // A refusal the guard intends (429 on a path over its ceiling) is not a broken page; everything else is.
    http_req_failed: ['rate<0.02'],
    http_req_duration: ['p(95)<2500'],
    'http_req_duration{scenario:book}': ['p(95)<4000'],
    checks: ['rate>0.98'],
  },
  discardResponseBodies: false,
};

const pick = (items) => (items && items.length ? items[Math.floor(Math.random() * items.length)] : null);

export function browse() {
  const path = pick(['/directory/listings', '/directory/villages', '/directory/areas', '/directory/places', '/directory/services']);
  const response = http.get(`${BASE}${path}`, { tags: { name: path } });
  check(response, { [`browse ${path}`]: (r) => r.status === 200 });
  sleep(Math.random() * 2 + 0.5);
}

export function openPlace() {
  const directory = http.get(`${BASE}/directory/listings`, { tags: { name: '/directory/listings' } });
  if (!check(directory, { 'directory answers': (r) => r.status === 200 })) return;
  const groups = directory.json('bySpecialty') || {};
  const place = pick(Object.values(groups).flat());
  if (!place) return;

  const placePage = http.get(`${BASE}/directory/listings/${place.id}/booking`, { tags: { name: '/directory/listings/:id/booking' } });
  check(placePage, { 'place page answers': (r) => r.status === 200 && typeof r.json('linked') === 'boolean' });

  // The clinic page is the heavier read: services, hours, doctors and the catalogue in one answer.
  if (placePage.json('branches') && placePage.json('branches').length) {
    const branch = pick(placePage.json('branches'));
    const clinic = http.get(`${BASE}/directory/clinics/${branch.id}`, { tags: { name: '/directory/clinics/:id' } });
    check(clinic, { 'clinic page answers': (r) => r.status === 200 });
  }
  sleep(Math.random() * 2 + 0.5);
}

export function book() {
  if (!SLOT_DATE) return;
  const services = http.get(`${BASE}/directory/services`, { tags: { name: '/directory/services' } });
  if (!check(services, { 'service list answers': (r) => r.status === 200 })) return;
  const service = (services.json('items') || []).find((item) => item.bookingMode === 'DIRECT');
  if (!service) return;

  const slots = http.get(`${BASE}/directory/services/${service.id}/slots?date=${SLOT_DATE}`, {
    tags: { name: '/directory/services/:id/slots' },
  });
  const slot = pick((slots.json('items') || []).filter((item) => item.remainingCapacity > 0));
  if (!slot) {
    console.log(`no open slot on ${SLOT_DATE}; the booking scenario has nothing to book`);
    return;
  }

  const started = Date.now();
  const created = http.post(
    `${BASE}/bookings`,
    JSON.stringify({
      branchServiceId: service.id,
      mode: 'DIRECT',
      patientName: 'مريض الحمل',
      patientPhone: `+2010${String(Math.floor(10000000 + Math.random() * 89999999))}`,
      slotId: slot.id,
      idempotencyKey: `peak-${__VU}-${__ITER}-${Date.now()}`,
    }),
    { headers: JSON_HEADERS, tags: { name: '/bookings' } },
  );
  bookingDuration.add(Date.now() - started);

  // 201 is a booking; 409 means another visitor took the last place in that slot, which is the right answer too.
  const ok = created.status === 201;
  bookingRate.add(ok);
  check(created, { 'booking answered 201 or 409': (r) => r.status === 201 || r.status === 409 });

  if (ok) {
    http.post(
      `${BASE}/bookings/manage/cancel`,
      JSON.stringify({
        publicReference: created.json('publicReference'),
        manageToken: created.json('manageToken'),
        reason: 'حمل اختباري',
      }),
      { headers: JSON_HEADERS, tags: { name: '/bookings/manage/cancel' } },
    );
  }
  sleep(1);
}
