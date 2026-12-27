// «مرفقات الزيارة»: what a file is allowed to be, and what leaves it before it is stored.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  ATTACHMENT_KINDS,
  MAX_ATTACHMENT_BYTES,
  STORE_CONSENT,
  downloadName,
  isAttachmentKind,
  sha256Of,
  sniffMime,
  stripImageMetadata,
} from '../dist/visit-attachments/attachments.defaults.js';

/** A JPEG the way a phone writes one: start of image, JFIF, an EXIF block that carries a GPS position, then the scan. */
function jpegWithExif() {
  const app0 = Buffer.concat([Buffer.from([0xff, 0xe0, 0x00, 0x10]), Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1')]);
  const exifBody = Buffer.from('Exif\0\0GPSLatitude31.04N', 'latin1');
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, 0x00, exifBody.length + 2]), exifBody]);
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x02]);
  const scan = Buffer.from('PICTUREBYTES', 'latin1');
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, app1, sos, scan]);
}

const pngChunk = (type, data) => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  return Buffer.concat([length, Buffer.from(type, 'latin1'), data, crc]);
};

/** A PNG with the text chunk a screenshot tool writes, next to the chunks a viewer needs. */
function pngWithText() {
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', Buffer.alloc(13, 1)),
    pngChunk('tEXt', Buffer.from('Software\0Screenshot', 'latin1')),
    pngChunk('IDAT', Buffer.from('PIXELS', 'latin1')),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const riffChunk = (fourcc, data) => {
  const size = Buffer.alloc(4);
  size.writeUInt32LE(data.length);
  return Buffer.concat([Buffer.from(fourcc, 'latin1'), size, data, data.length % 2 ? Buffer.from([0]) : Buffer.alloc(0)]);
};

/** A WebP whose EXIF chunk holds the phone's own note about where the picture was taken. */
function webpWithExif() {
  const body = Buffer.concat([
    riffChunk('EXIF', Buffer.from('GPS 31.04 30.99', 'latin1')),
    riffChunk('VP8 ', Buffer.from('LOSSLESSISH', 'latin1')),
  ]);
  const header = Buffer.concat([Buffer.from('RIFF', 'latin1'), Buffer.alloc(4), Buffer.from('WEBP', 'latin1')]);
  header.writeUInt32LE(body.length + 4, 4);
  return Buffer.concat([header, body]);
}

test('a file is typed by its own first bytes, never by what the browser called it', () => {
  assert.equal(sniffMime(jpegWithExif()), 'image/jpeg');
  assert.equal(sniffMime(pngWithText()), 'image/png');
  assert.equal(sniffMime(webpWithExif()), 'image/webp');
  assert.equal(sniffMime(Buffer.from('%PDF-1.7\n%âãÏÓ', 'latin1')), 'application/pdf');
  for (const notAllowed of [
    Buffer.from('GIF89a.......', 'latin1'),
    Buffer.from('<html><body>hi</body></html>', 'latin1'),
    Buffer.from('PK\u0003\u0004 zip', 'latin1'),
    Buffer.from([0xff, 0xd8]),
    Buffer.alloc(0),
  ])
    assert.equal(sniffMime(notAllowed), null);
});

test('the EXIF block, and the position inside it, never reaches the stored bytes', () => {
  const original = jpegWithExif();
  const stripped = stripImageMetadata(original, 'image/jpeg');
  assert.equal(stripped.includes(Buffer.from('GPSLatitude')), false);
  assert.equal(stripped.includes(Buffer.from([0xff, 0xe1])), false);
  assert.equal(stripped.includes(Buffer.from('JFIF', 'latin1')), true);
  assert.equal(stripped.includes(Buffer.from('PICTUREBYTES', 'latin1')), true);
  assert.ok(stripped.length < original.length);
  assert.deepEqual(stripped.subarray(0, 2), Buffer.from([0xff, 0xd8]));
});

test('a PNG keeps the chunks a viewer needs and loses the text ones', () => {
  const stripped = stripImageMetadata(pngWithText(), 'image/png');
  assert.equal(stripped.includes(Buffer.from('Screenshot', 'latin1')), false);
  for (const kept of ['IHDR', 'IDAT', 'IEND']) assert.equal(stripped.includes(Buffer.from(kept, 'latin1')), true, kept);
  assert.deepEqual(stripped.subarray(0, 8), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
});

test('a WebP loses its EXIF chunk and its RIFF length is rewritten to match', () => {
  const original = webpWithExif();
  const stripped = stripImageMetadata(original, 'image/webp');
  assert.equal(stripped.includes(Buffer.from('EXIF', 'latin1')), false);
  assert.equal(stripped.includes(Buffer.from('GPS 31.04', 'latin1')), false);
  assert.equal(stripped.includes(Buffer.from('VP8 ', 'latin1')), true);
  assert.equal(stripped.readUInt32LE(4), stripped.length - 8);
});

test('a PDF and anything unrecognised are stored exactly as they arrived', () => {
  const pdf = Buffer.from('%PDF-1.7\nsomething the lab printed', 'latin1');
  assert.deepEqual(stripImageMetadata(pdf, 'application/pdf'), pdf);
});

test('the download name comes from the clinic own title, with the extension the bytes deserve', () => {
  assert.equal(downloadName('روشتة أكتوبر', 'IMG_2031.HEIC', 'image/jpeg'), 'روشتة أكتوبر.jpg');
  assert.equal(downloadName(null, 'lab-result.pdf', 'application/pdf'), 'lab-result.pdf');
  assert.equal(downloadName(null, 'scan', 'image/png'), 'scan.png');
  assert.equal(downloadName('a/b\\c', 'x.pdf', 'application/pdf'), 'a b c.pdf');
  assert.equal(downloadName(null, '', 'image/webp'), 'مرفق.webp');
});

test('the agreement the patient reads is versioned, and its hash is the hash of its own words', () => {
  assert.match(STORE_CONSENT.version, /^\d{4}-\d{2}-\d{2}\.\d+$/);
  assert.equal(STORE_CONSENT.points.length >= 3, true);
  assert.equal(STORE_CONSENT.text.startsWith(STORE_CONSENT.title), true);
  assert.equal(createHash('sha256').update(STORE_CONSENT.text, 'utf8').digest('hex'), STORE_CONSENT.sha256);
  assert.equal(STORE_CONSENT.text.includes('العيادة اللي رفعتها هي الوحيدة'), true);
  assert.equal(STORE_CONSENT.text.includes('مفيش لينك عام'), true);
});

test('only the kinds the screens offer are accepted', () => {
  assert.deepEqual([...ATTACHMENT_KINDS], ['PRESCRIPTION', 'LAB', 'RADIOLOGY', 'OTHER']);
  assert.equal(isAttachmentKind('LAB'), true);
  assert.equal(isAttachmentKind('lab'), false);
  assert.equal(isAttachmentKind('XRAY'), false);
  assert.equal(MAX_ATTACHMENT_BYTES, 2_000_000);
  assert.equal(sha256Of(Buffer.from('abc')).length, 64);
});
