// The round-trip rule for anything that rewrites a file: build it, strip it, and open the result with a real decoder.
//
// The first version of this feature kept only the APPn segments it knew and quietly threw away the quantisation tables,
// the frame header and the Huffman tables with the EXIF. Every check that looked at the bytes passed: the EXIF was
// gone, the JFIF marker was still there, the file was shorter. The picture was destroyed. So this test does not ask
// "did the metadata go?" only: it opens the file before and after with sharp and compares format, width and height.
import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { stripImageMetadata, sniffMime } from '../dist/visit-attachments/attachments.defaults.js';

const WIDTH = 96;
const HEIGHT = 64;

/** A real JPEG with a real EXIF block: a camera name and a GPS position, exactly what a phone writes. */
async function jpegWithExifAndGps() {
  const pixels = Buffer.alloc(WIDTH * HEIGHT * 3);
  for (let i = 0; i < WIDTH * HEIGHT; i += 1) {
    pixels[i * 3] = (i * 7) % 255;
    pixels[i * 3 + 1] = (i * 3) % 255;
    pixels[i * 3 + 2] = (i * 11) % 255;
  }
  // sharp writes the EXIF block into the file itself; the values are the ones a phone would put there.
  return sharp(pixels, { raw: { width: WIDTH, height: HEIGHT, channels: 3 } })
    .withExif({
      IFD0: { Make: 'TestPhone', Model: 'ModelX', Software: 'camera-app' },
      IFD3: {
        GPSLatitudeRef: 'N',
        GPSLatitude: '31/1 12/1 3/1',
        GPSLongitudeRef: 'E',
        GPSLongitude: '29/1 55/1 7/1',
      },
    })
    .jpeg({ quality: 82 })
    .toBuffer();
}

async function pngWithText() {
  const pixels = Buffer.alloc(WIDTH * HEIGHT * 3, 90);
  return sharp(pixels, { raw: { width: WIDTH, height: HEIGHT, channels: 3 } })
    .withMetadata({ exif: { IFD0: { Copyright: 'SecretName' } } })
    .png()
    .toBuffer();
}

test('a stripped JPEG still opens, at the same size, and no longer carries the position', async () => {
  const original = await jpegWithExifAndGps();
  const before = await sharp(original).metadata();
  assert.equal(before.format, 'jpeg');
  assert.equal(before.width, WIDTH);
  assert.equal(before.height, HEIGHT);
  assert.ok(before.exif, 'the fixture really does carry an EXIF block');

  assert.equal(sniffMime(original), 'image/jpeg');
  const stripped = stripImageMetadata(original, 'image/jpeg');

  // The whole point: a real decoder opens it.
  const after = await sharp(stripped).metadata();
  assert.equal(after.format, 'jpeg');
  assert.equal(after.width, WIDTH, 'the picture is still the same width');
  assert.equal(after.height, HEIGHT, 'the picture is still the same height');
  assert.equal(after.exif, undefined, 'the EXIF block, and the GPS inside it, is gone');
  assert.equal(stripped.includes(Buffer.from('TestPhone')), false);
  assert.equal(stripped.includes(Buffer.from('GPSLatitude')), false);
  assert.ok(stripped.length < original.length);

  // And it still decodes to pixels, not just to a header.
  const pixels = await sharp(stripped).raw().toBuffer();
  assert.equal(pixels.length, WIDTH * HEIGHT * 3);
});

test('the segments a JPEG cannot live without are still there after the strip', async () => {
  const stripped = stripImageMetadata(await jpegWithExifAndGps(), 'image/jpeg');
  const markers = [];
  let at = 2;
  while (at + 4 <= stripped.length) {
    if (stripped[at] !== 0xff) break;
    const marker = stripped[at + 1];
    if (marker === 0xda) {
      markers.push('SOS');
      break;
    }
    markers.push(marker.toString(16));
    at += 2 + stripped.readUInt16BE(at + 2);
  }
  assert.ok(markers.includes('db'), 'DQT: the quantisation tables');
  assert.ok(markers.includes('c0'), 'SOF0: the frame header');
  assert.ok(markers.includes('c4'), 'DHT: the Huffman tables');
  assert.ok(markers.includes('SOS'), 'SOS: the picture data');
  assert.equal(markers.includes('e1'), false, 'APP1 (EXIF) is the thing that goes');
  assert.equal(stripped.readUInt16BE(stripped.length - 2), 0xffd9, 'the file still ends with EOI');
});

test('a stripped PNG still opens, at the same size, with its text chunks gone', async () => {
  const original = await pngWithText();
  const before = await sharp(original).metadata();
  assert.equal(before.format, 'png');
  const stripped = stripImageMetadata(original, 'image/png');
  const after = await sharp(stripped).metadata();
  assert.equal(after.format, 'png');
  assert.equal(after.width, WIDTH);
  assert.equal(after.height, HEIGHT);
  assert.equal(stripped.includes(Buffer.from('SecretName')), false);
  const pixels = await sharp(stripped).raw().toBuffer();
  assert.equal(pixels.length, WIDTH * HEIGHT * (after.channels ?? 3));
});

test('a PDF is handed back untouched: rewriting a patient document can break it', async () => {
  const pdf = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
  assert.deepEqual(stripImageMetadata(pdf, 'application/pdf'), pdf);
});
