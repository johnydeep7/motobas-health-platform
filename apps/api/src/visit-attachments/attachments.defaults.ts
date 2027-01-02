import { createHash } from 'node:crypto';

/**
 * «مرفقات الزيارة»: what a visit file may be, how big, and the agreement the patient gives about it.
 *
 * Kept as plain values and pure functions so the rules can be read, argued about and tested without a database or a
 * running server: the service only carries them out.
 *
 * The feature is closed by default, on two switches: the platform's VISIT_ATTACHMENTS and the clinic's own
 * `attachmentsEnabled`. These are real medical documents — a prescription, a lab result, a scan — and nothing is
 * stored while either switch is closed.
 */

/** What one file may be: a picture of a paper, or the PDF a lab or a radiology centre printed. Nothing executable. */
export const ATTACHMENT_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

/** 2 MB of bytes. A phone photo of a prescription is far under it; a twenty-page scan is refused with a clear message. */
export const MAX_ATTACHMENT_BYTES = 2_000_000;

/** The request carries the bytes as base64, which is a third larger than the file itself. */
export const MAX_ATTACHMENT_BASE64 = Math.ceil((MAX_ATTACHMENT_BYTES * 4) / 3) + 16;

/** How many files one visit may hold. Past this the clinic should be filing a different visit, not a folder. */
export const MAX_ATTACHMENTS_PER_VISIT = 10;

/** The kinds a clinic picks from, in the order the screen shows them. */
export const ATTACHMENT_KINDS = ['PRESCRIPTION', 'LAB', 'RADIOLOGY', 'OTHER'] as const;
export type AttachmentKindValue = (typeof ATTACHMENT_KINDS)[number];

export const ATTACHMENT_KIND_AR: Record<AttachmentKindValue, string> = {
  PRESCRIPTION: 'روشتة',
  LAB: 'تحاليل',
  RADIOLOGY: 'أشعة',
  OTHER: 'مستند تاني',
};

export const isAttachmentKind = (value: unknown): value is AttachmentKindValue =>
  typeof value === 'string' && (ATTACHMENT_KINDS as readonly string[]).includes(value);

/**
 * The first bytes of each format we accept. The type stored is what the bytes are, never what the browser claimed: a
 * file named `.pdf` that starts with a JPEG header is a JPEG, and one that starts with neither is refused.
 */
export function sniffMime(bytes: Buffer): string | null {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (bytes.length > 12 && bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP')
    return 'image/webp';
  if (bytes.length > 5 && bytes.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  return null;
}

/**
 * Drops what should not travel with a medical picture: EXIF (the phone model, the software, and often the GPS position
 * of the clinic or of the patient's home), XMP, IPTC, comments and the creation dates.
 *
 * A JPEG is a run of marker segments; the picture itself starts at SOS. We keep the start of image, the JFIF header,
 * the colour profile and the Adobe segment — everything a viewer needs to draw the picture the same way — and drop the
 * rest. A PNG is a run of chunks, and only the ones a viewer needs are kept. A WebP is a RIFF chunk list, and its
 * EXIF/XMP chunks are dropped the same way. A PDF is returned untouched: rewriting one without an encoder risks
 * corrupting a document a patient may need, so its internal metadata is not stripped and the PR says so.
 */
export function stripImageMetadata(bytes: Buffer, mimeType: string): Buffer {
  if (mimeType === 'image/jpeg') return stripJpeg(bytes);
  if (mimeType === 'image/png') return stripPng(bytes);
  if (mimeType === 'image/webp') return stripWebp(bytes);
  return bytes;
}

function stripJpeg(bytes: Buffer): Buffer {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return bytes;
  const parts: Buffer[] = [Buffer.from([0xff, 0xd8])];
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return bytes; // not a segment we understand: keep the original rather than cut it
    const marker = bytes[at + 1];
    // Start of scan: the compressed picture and everything after it is copied as it is.
    if (marker === 0xda) {
      parts.push(bytes.subarray(at));
      return Buffer.concat(parts);
    }
    const length = bytes.readUInt16BE(at + 2);
    if (length < 2 || at + 2 + length > bytes.length) return bytes;
    const segment = bytes.subarray(at, at + 2 + length);
    // What goes is the metadata, not the picture. APP1 is EXIF/XMP, APP13 is Photoshop/IPTC, the other APPn markers
    // carry whatever the camera or the phone wrote, and COM is a free-text comment: all of those are dropped.
    // Everything else is kept, and that has to include the segments that are not APPn at all: DQT (the quantisation
    // tables), SOF0 (the frame header) and DHT (the Huffman tables) are what makes the bytes a picture. Dropping them
    // leaves a file that still starts like a JPEG and cannot be opened by anything.
    const isApp = marker >= 0xe0 && marker <= 0xef;
    const carriesMetadata = (isApp && marker !== 0xe0 && marker !== 0xe2 && marker !== 0xee) || marker === 0xfe;
    if (!carriesMetadata) parts.push(segment);
    at += 2 + length;
  }
  return bytes;
}

const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'sRGB', 'iCCP', 'pHYs', 'bKGD']);

function stripPng(bytes: Buffer): Buffer {
  if (bytes.length < 8) return bytes;
  const parts: Buffer[] = [bytes.subarray(0, 8)];
  let at = 8;
  while (at + 12 <= bytes.length) {
    const length = bytes.readUInt32BE(at);
    const type = bytes.subarray(at + 4, at + 8).toString('latin1');
    const end = at + 12 + length;
    if (length > bytes.length || end > bytes.length) return bytes;
    if (PNG_KEEP.has(type)) parts.push(bytes.subarray(at, end));
    at = end;
    if (type === 'IEND') break;
  }
  return Buffer.concat(parts);
}

/** The RIFF chunks a WebP viewer needs; EXIF and XMP are dropped and the RIFF length is rewritten to match. */
const WEBP_KEEP = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ANIM', 'ANMF', 'ICCP']);

function stripWebp(bytes: Buffer): Buffer {
  if (bytes.length < 12) return bytes;
  const kept: Buffer[] = [];
  let at = 12;
  while (at + 8 <= bytes.length) {
    const fourcc = bytes.subarray(at, at + 4).toString('latin1');
    const size = bytes.readUInt32LE(at + 4);
    const end = at + 8 + size + (size % 2); // chunks are padded to an even length
    if (end > bytes.length) return bytes;
    if (WEBP_KEEP.has(fourcc)) kept.push(bytes.subarray(at, end));
    at = end;
  }
  const body = Buffer.concat(kept);
  const header = Buffer.from(bytes.subarray(0, 12));
  header.writeUInt32LE(body.length + 4, 4);
  return Buffer.concat([header, body]);
}

/** The hash of the bytes as they are stored, so the same file filed twice is visible. */
export const sha256Of = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

/**
 * The agreement, written as the patient reads it. Changing the words means a new VERSION, never an edit under the old
 * one, and every stored consent keeps the exact text that was on screen and the hash of it.
 */
export const ATTACHMENT_CONSENT_VERSION = '2026-12-27.1';

const CONSENT_POINTS = [
  'المرفقات دي (الروشتة أو التحاليل أو الأشعة) بتتحفظ على «ميعاد» ومعاها رقم الحجز، عشان تقدر ترجع تشوفها في أي وقت من صفحة متابعة الحجز.',
  'العيادة اللي رفعتها هي الوحيدة اللي تقدر تشوفها. مفيش عيادة تانية ولا أي حد في المنصة بيشوفها.',
  'مفيش لينك عام بيوصلها: بتنزل بس بعد ما تدخل برقم الحجز ورمز الإدارة، أو من حساب العيادة اللي رفعتها.',
  'تقدر تسحب موافقتك في أي وقت من صفحة متابعة الحجز، وساعتها المرفقات بتتمسح.',
];

export interface AttachmentConsentText {
  version: string;
  title: string;
  points: string[];
  text: string;
  sha256: string;
}

const build = (title: string, points: string[]): AttachmentConsentText => {
  const text = [title, ...points].join('\n\n');
  return { version: ATTACHMENT_CONSENT_VERSION, title, points, text, sha256: sha256Of(Buffer.from(text, 'utf8')) };
};

export const STORE_CONSENT = build('موافقة على حفظ مرفقات الزيارة', CONSENT_POINTS);

/** The name a download lands with: the clinic's own title when it wrote one, and the extension the bytes deserve. */
export function downloadName(titleAr: string | null, fileName: string, mimeType: string): string {
  const base = (titleAr?.trim() || fileName.replace(/\.[^.]+$/, '') || 'مرفق')
    .replace(/[\\/:*?"<>|\n\r]/g, ' ')
    .slice(0, 120)
    .trim();
  const ext = mimeType === 'application/pdf' ? 'pdf' : mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  return `${base}.${ext}`;
}
