// «مين زار» في العدّادات: العنوان بيتحفظ بصمة مشفّرة مش العنوان نفسه، واسم المتصفح بيتحفظ مقصوص عند حدّ العمود،
// والاتنين بيتكتبوا على كل عدّاد في نفس الطلب عشان ترافيك الليل يتفسّر من غير ما نسجّل هوية حد.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { AnalyticsService } from '../dist/analytics/analytics.service.js';

const salt = () => process.env.SECURITY_EVENT_SALT ?? 'motobas-security';
const sha = (v) => createHash('sha256').update(`${salt()}:${v}`).digest('hex').slice(0, 32);

function fakePrisma() {
  const state = { rows: [] };
  return {
    state,
    organization: { findUnique: async () => null },
    directoryListing: { findUnique: async () => null },
    analyticsEvent: {
      createMany: async ({ data }) => {
        state.rows.push(...data);
        return { count: data.length };
      },
    },
  };
}

test('the address is stored as a salted hash, and the address itself never reaches a row', async () => {
  const prisma = fakePrisma();
  await new AnalyticsService(prisma).track(
    { type: 'PAGE_VIEW' },
    { ip: '203.0.113.9', userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/120' },
  );
  const [row] = prisma.state.rows;
  assert.equal(row.ipHash, sha('203.0.113.9'));
  assert.equal(row.ipHash.length, 32);
  assert.ok(!JSON.stringify(row).includes('203.0.113.9'), 'the raw address must not be stored');
  assert.equal(row.userAgent, 'Mozilla/5.0 (Windows NT 10.0) Chrome/120');
});

test('the same caller keeps one hash, a different caller gets another', async () => {
  const prisma = fakePrisma();
  const svc = new AnalyticsService(prisma);
  await svc.track({ type: 'PAGE_VIEW' }, { ip: '203.0.113.9' });
  await svc.track({ type: 'PAGE_VIEW' }, { ip: '203.0.113.9' });
  await svc.track({ type: 'PAGE_VIEW' }, { ip: '198.51.100.7' });
  const [a, b, c] = prisma.state.rows;
  assert.equal(a.ipHash, b.ipHash);
  assert.notEqual(a.ipHash, c.ipHash);
});

test('a long agent is cut to the column, and control characters are taken out', async () => {
  const prisma = fakePrisma();
  const long = `Mozilla/5.0 ${'x'.repeat(400)}`;
  await new AnalyticsService(prisma).track({ type: 'PAGE_VIEW' }, { ip: '203.0.113.9', userAgent: long });
  await new AnalyticsService(prisma).track({ type: 'PAGE_VIEW' }, { ip: '203.0.113.9', userAgent: 'bot\u0000/1.0\n(health)' });
  const [cut, cleaned] = prisma.state.rows;
  assert.equal(cut.userAgent.length, 300);
  assert.equal(cleaned.userAgent, 'bot /1.0 (health)');
});

test('a request with nothing to say stores nothing extra', async () => {
  const prisma = fakePrisma();
  await new AnalyticsService(prisma).track({ type: 'PAGE_VIEW' }, {});
  await new AnalyticsService(prisma).track({ type: 'PAGE_VIEW' });
  for (const row of prisma.state.rows) {
    assert.equal(row.ipHash, undefined);
    assert.equal(row.userAgent, undefined);
  }
});

test('a batch carries the visitor on every counter it writes', async () => {
  const prisma = fakePrisma();
  await new AnalyticsService(prisma).trackMany([{ type: 'PAGE_VIEW' }, { type: 'PROVIDER_VIEW' }, { type: 'BOOKING_STARTED' }], {
    ip: '203.0.113.9',
    userAgent: 'curl/8.5.0',
  });
  assert.equal(prisma.state.rows.length, 3);
  for (const row of prisma.state.rows) {
    assert.equal(row.ipHash, sha('203.0.113.9'));
    assert.equal(row.userAgent, 'curl/8.5.0');
  }
});
