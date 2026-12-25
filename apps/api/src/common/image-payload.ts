import { BadRequestException } from '@nestjs/common';

/**
 * One image the browser already shrank before sending it: base64 of the bytes, the type it claims to be, and the
 * pixel size the browser measured. The API never trusts the claim: the first bytes must really be that image, so a
 * public page can never be made to serve something else.
 */
export type ImagePayload = {
  data: string;
  mimeType: string;
  width?: number | null;
  height?: number | null;
};

/** A photo or an advertisement is capped well under the request body limit, so an upload can never fill the database. */
export const MAX_IMAGE_BYTES = 1_400_000;
export const IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

/** The first bytes of the three formats we accept; anything else is refused instead of stored. */
export function hasImageSignature(bytes: Buffer, mimeType: string): boolean {
  if (mimeType === 'image/jpeg') return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mimeType === 'image/png')
    return bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (mimeType === 'image/webp')
    return bytes.length > 12 && bytes.subarray(0, 4).toString('latin1') === 'RIFF' && bytes.subarray(8, 12).toString('latin1') === 'WEBP';
  return false;
}

/**
 * Checks a browser-shrunk image and hands back the bytes to store. The messages are the ones a facility already sees
 * for its page photos, so nothing about a failed upload changed for them.
 */
export function decodeImagePayload(
  payload: ImagePayload,
  options: { maxBytes?: number; label?: string } = {},
): {
  buffer: Buffer;
  mimeType: string;
  width: number | null;
  height: number | null;
} {
  const maxBytes = options.maxBytes ?? MAX_IMAGE_BYTES;
  const label = options.label ?? 'The photo';
  if (!IMAGE_MIME.has(payload.mimeType))
    throw new BadRequestException({ code: 'FACILITY_PHOTO_TYPE', message: 'Only JPEG, PNG or WebP photos are accepted' });
  // Base64 carries 4 bytes for every 3 it encodes; check the decoded size before touching the database.
  const estimated = Math.floor((payload.data.length * 3) / 4);
  if (estimated > maxBytes)
    throw new BadRequestException({
      code: 'COMMON_X_IS_TOO_LARGE_IT_MUST',
      message: `${label} is too large; it must be under ${(maxBytes / 1_000_000).toFixed(1)} MB`,
      label: label,
    });
  let buffer: Buffer;
  try {
    buffer = Buffer.from(payload.data, 'base64');
  } catch {
    throw new BadRequestException({ code: 'FACILITY_PHOTO_BASE64', message: 'The photo data is not valid base64' });
  }
  if (buffer.length < 100) throw new BadRequestException({ code: 'FACILITY_PHOTO_EMPTY', message: 'The photo data is empty' });
  if (buffer.length > maxBytes)
    throw new BadRequestException({
      code: 'COMMON_X_IS_TOO_LARGE_IT_MUST',
      message: `${label} is too large; it must be under ${(maxBytes / 1_000_000).toFixed(1)} MB`,
      label: label,
    });
  if (!hasImageSignature(buffer, payload.mimeType))
    throw new BadRequestException({ code: 'FACILITY_PHOTO_MISMATCH', message: 'The photo data does not match its type' });
  return { buffer, mimeType: payload.mimeType, width: payload.width ?? null, height: payload.height ?? null };
}
