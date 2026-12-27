import { createHash } from 'node:crypto';

/**
 * «مرفقات الزيارة»: what a visit file may be, how big, and the two agreements the patient gives about it.
 *
 * Kept as pure values and pure functions so the rules can be read, argued about and tested without a database or a
 * running server: the controller only carries them out.
 *
 * The feature is off by default (the VISIT_ATTACHMENTS switch), because these are real medical documents: a
 * prescription, a lab result, a scan. Nothing is stored while the switch is closed.
 */

/** What one file may be: a picture of a paper, or a PDF the lab printed. Nothing else, and nothing executable. */
export const ATTACHMENT_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

/** 2 MB of bytes. A phone photo of a prescription is far under it; a 20-page scan is refused with a clear message. */
export const MAX_ATTACHMENT_BYTES = 2_000_000;
/** The request body carries the bytes as base64, so it is a third larger than the file itself. */
export const MAX_ATTACHMENT_BASE64 = Math.ceil((MAX_ATTACHMENT_BYTES * 4) / 3) + 16;
/** How many files one visit may hold. Past this the clinic should be filing a different visit, not a folder. */
export const MAX_ATTACHMENTS_PER_VISIT = 10;
/** How many days a file is kept, counted from the visit. The owner can change it in the panel. */
export const DEFAULT_RETENTION_DAYS = 365 * 3;
/** The kinds a clinic picks from, in the order the screen shows them. */
export const ATTACHMENT_KINDS = ['PRESCRIPTION', 'LAB', 'RADIOLOGY', 'OTHER'] as const;
export type AttachmentKindValue = (typeof ATTACHMENT_KINDS)[number];
export const ATTACHMENT_KIND_AR: Record<AttachmentKindValue, string> = {
  PRESCRIPTION: 'روشتة',
  LAB: 'تحاليل',
  RADIOLOGY: 'أشعة',
  OTHER: 'مستند تاني',
};

/** The first bytes of each format we accept. The type is what the bytes are, never what the browser claimed. */
export function sniffMime(bytes: Buffer): string | null {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (bytes.length > 12 && bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP')
    return 'image/webp';
  if (bytes.length > 5 && bytes.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  return null;
}

/**
 * Drops what should not travel with a medical picture: EXIF (which carries the phone model, the software, and often the
 * GPS position of the clinic or the patient's home), XMP, IPTC, comments and the creation dates.
 *
 * A JPEG is a run of segments; the picture itself starts at SOS. We keep the start-of-image, the JFIF header and
 * everything from SOS onward, and drop every other marker segment. A PNG is a run of chunks; we keep the ones a viewer
 * needs to draw the image and drop the text, time and EXIF chunks. A WebP or a PDF is returned untouched: rewriting
 * either without a full encoder risks corrupting a document the patient may need, and the note in the PR says so.
 */
export function stripImageMetadata(bytes: Buffer, mimeType: string): Buffer {
  if (mimeType === 'image/jpeg') return stripJpeg(bytes);
  if (mimeType === 'image/png') return stripPng(bytes);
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
    // APP0 is the JFIF header every viewer expects; everything else before the picture is metadata.
    if (marker === 0xe0) parts.push(segment);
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

/** The stored hash: of the bytes as they are kept, so the same file filed twice is visible. */
export const sha256Of = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

/**
 * The two agreements, written as the patient reads them. Changing the words means a new VERSION, never an edit under
 * the old one, and every stored consent keeps the exact text that was on screen.
 */
export const ATTACHMENT_CONSENT_VERSION = '2026-12-27.1';

const STORE_POINTS = [
  'المرفقات دي بتتحفظ على «ميعاد» ومعاها رقم الحجز، عشان تقدر ترجع تشوفها في أي وقت من صفحة متابعة الحجز.',
  'العيادة اللي رفعتها هي الوحيدة اللي تشوفها. أي عيادة تانية ما تشوفهاش إلا لو انت وافقت من صفحتك على مشاركتها معاها بالاسم.',
  'بتنزل من الموقع بس بعد ما تدخل برقم الحجز ورمز الإدارة، ومفيش لينك عام بيوصلها.',
  'تقدر تطلب مسحها في أي وقت من صفحة متابعة الحجز أو من صفحة «حذف بياناتك».',
];
const SHARE_POINTS = [
  'الموافقة دي بتخلي العيادة اللي اخترتها تشوف مرفقات الزيارة دي بس، ومش بتفتح لها أي زيارة تانية.',
  'تقدر تلغيها في أي وقت من نفس الصفحة، والإلغاء بيمنع الوصول من اللحظة اللي تلغي فيها.',
  'العيادة اللي رفعت المرفقات بتفضل شايفاها زي ما هي.',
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

export const STORE_CONSENT = build('موافقة على حفظ مرفقات الزيارة', STORE_POINTS);
export const SHARE_CONSENT = build('موافقة على مشاركة مرفقات الزيارة مع عيادة', SHARE_POINTS);

/** The name a download lands with: the clinic's own title when it wrote one, and the extension the bytes deserve. */
export function downloadName(titleAr: string | null, fileName: string, mimeType: string): string {
  const base = (titleAr?.trim() || fileName.replace(/\.[^.]+$/, '') || 'مرفق')
    .replace(/[\\/:*?"<>|\n\r]/g, ' ')
    .slice(0, 120)
    .trim();
  const ext = mimeType === 'application/pdf' ? 'pdf' : mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  return `${base}.${ext}`;
}
