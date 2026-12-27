// «مرفقات الزيارة» و«تذكير المتابعة»: the rules that decide what a file may be, what is stripped from it, and when a
// follow-up reminder is due. Pure functions only: no database, no server.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ATTACHMENT_CONSENT_VERSION,
  MAX_ATTACHMENT_BYTES,
  SHARE_CONSENT,
  STORE_CONSENT,
  downloadName,
  sha256Of,
  sniffMime,
  stripImageMetadata,
} from '../dist/visit-attachments/attachments.defaults.js';
import {
  addDaysToKey,
  buildFollowUpSettings,
  cairoDayKey,
  dueDateFrom,
  intervalProblem,
  renderFollowUpMessage,
} from '../dist/visit-follow-ups/follow-ups.defaults.js';

const jpeg = () =>
  Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    // APP0 (JFIF) kept
    Buffer.from([0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]),
    // APP1 (EXIF, with the phone model in it) dropped
    Buffer.from([0xff, 0xe1, 0x00, 0x0c, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x4d, 0x4d, 0x00, 0x2a]),
    // COM dropped
    Buffer.from([0xff, 0xfe, 0x00, 0x06, 0x68, 0x65, 0x6c, 0x6c, 0x6f]),
    // SOS and the picture
    Buffer.from([0xff, 0xda, 0x00, 0x02, 0x11, 0x22, 0xff, 0xd9]),
  ]);

const png = () => {
  const chunk = (type, body) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length, 0);
    head.write(type, 4, 'latin1');
    return Buffer.concat([head, body, Buffer.alloc(4)]);
  };
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', Buffer.alloc(13)),
    chunk('tEXt', Buffer.from('Author\0Dr Who', 'latin1')),
    chunk('IDAT', Buffer.from([1, 2, 3])),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};

test('the type is what the bytes are, never what the browser claimed', () => {
  assert.equal(sniffMime(jpeg()), 'image/jpeg');
  assert.equal(sniffMime(png()), 'image/png');
  assert.equal(sniffMime(Buffer.from('%PDF-1.7\n...')), 'application/pdf');
  assert.equal(sniffMime(Buffer.from('<html>not a document</html>')), null);
  assert.equal(sniffMime(Buffer.from([0x4d, 0x5a, 0x90, 0x00])), null);
});

test('a JPEG keeps its picture and loses EXIF and comments', () => {
  const before = jpeg();
  const after = stripImageMetadata(before, 'image/jpeg');
  assert.ok(after.length < before.length);
  assert.equal(after[0], 0xff);
  assert.equal(after[1], 0xd8);
  assert.ok(after.includes(Buffer.from('JFIF')));
  assert.ok(!after.includes(Buffer.from('Exif')));
  assert.ok(!after.includes(Buffer.from('hello')));
  assert.ok(after.includes(Buffer.from([0x11, 0x22, 0xff, 0xd9])));
});

test('a PNG keeps what a viewer needs and loses its text chunks', () => {
  const after = stripImageMetadata(png(), 'image/png');
  const text = after.toString('latin1');
  assert.ok(!text.includes('tEXt'));
  assert.ok(!text.includes('Dr Who'));
  assert.ok(text.includes('IHDR'));
  assert.ok(text.includes('IDAT'));
  assert.ok(text.includes('IEND'));
});

test('a PDF is stored as it is: rewriting it without an encoder could corrupt a document a patient needs', () => {
  const pdf = Buffer.from('%PDF-1.7\nbody');
  assert.deepEqual(stripImageMetadata(pdf, 'application/pdf'), pdf);
});

test('the stored hash is of the bytes that are kept', () => {
  const bytes = Buffer.from('abc');
  assert.equal(sha256Of(bytes), sha256Of(Buffer.from('abc')));
  assert.notEqual(sha256Of(bytes), sha256Of(Buffer.from('abd')));
});

test('a download lands with the clinic name and the extension the bytes deserve', () => {
  assert.equal(downloadName('روشتة', 'IMG_2031.HEIC', 'image/jpeg'), 'روشتة.jpg');
  assert.equal(downloadName(null, 'lab-result.pdf', 'application/pdf'), 'lab-result.pdf');
  assert.equal(downloadName('a/b:c', 'x.png', 'image/png'), 'a b c.png');
});

test('both agreements name a version and carry the exact text they hash', () => {
  for (const consent of [STORE_CONSENT, SHARE_CONSENT]) {
    assert.equal(consent.version, ATTACHMENT_CONSENT_VERSION);
    assert.ok(consent.text.includes(consent.title));
    assert.equal(consent.sha256, sha256Of(Buffer.from(consent.text, 'utf8')));
    assert.ok(consent.points.length >= 3);
  }
});

test('the file cap is a real number of bytes, not a promise in a sentence', () => {
  assert.ok(MAX_ATTACHMENT_BYTES > 500_000 && MAX_ATTACHMENT_BYTES <= 5_000_000);
});

test('a missing settings row reads as the shipped values', () => {
  const s = buildFollowUpSettings(null);
  assert.equal(s.defaultIntervalDays, 14);
  assert.equal(s.minIntervalDays, 1);
  assert.equal(s.maxIntervalDays, 365);
  assert.ok(s.bodyAr.includes('{clinic}'));
});

test('a saved row outside the allowed range falls back instead of being obeyed', () => {
  assert.equal(buildFollowUpSettings({ defaultIntervalDays: 400 }).defaultIntervalDays, 14);
  assert.equal(buildFollowUpSettings({ defaultIntervalDays: 30 }).defaultIntervalDays, 30);
  assert.equal(buildFollowUpSettings({ minIntervalDays: 10, maxIntervalDays: 5 }).maxIntervalDays, 365);
});

test('an interval the screen should refuse is refused with a sentence', () => {
  const s = buildFollowUpSettings({ minIntervalDays: 3, maxIntervalDays: 90 });
  assert.match(intervalProblem(2, s), /أقل مدة/);
  assert.match(intervalProblem(91, s), /أطول مدة/);
  assert.equal(intervalProblem(30, s), null);
  assert.match(intervalProblem(1.5, s), /صحيح/);
});

test('the reminder day is counted on the Cairo calendar, not on the clock', () => {
  // 23:30 Cairo on 1 January is already 21:30 UTC the same day; adding two days must still land on 3 January.
  const visit = new Date('2026-01-01T21:30:00.000Z');
  assert.equal(cairoDayKey(visit), '2026-01-01');
  assert.equal(dueDateFrom(visit, 2).toISOString(), '2026-01-03T00:00:00.000Z');
  assert.equal(addDaysToKey('2026-02-27', 2), '2026-03-01');
  assert.equal(addDaysToKey('2026-12-31', 1), '2027-01-01');
});

test('the reminder replaces every placeholder the panel offers', () => {
  const message = renderFollowUpMessage(
    { titleAr: 'متابعة {clinic}', bodyAr: 'بعد {days} يوم في {service}' },
    { clinic: 'عيادة النور', service: 'كشف أطفال', days: 14 },
  );
  assert.equal(message.title, 'متابعة عيادة النور');
  assert.equal(message.body, 'بعد 14 يوم في كشف أطفال');
});
