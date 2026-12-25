import { BadRequestException } from '@nestjs/common';

export function normalizePhone(value: string): string {
  const normalized = value.replace(/[\s()-]/g, '');
  if (/^01[0125][0-9]{8}$/.test(normalized)) return `+20${normalized.slice(1)}`;
  if (/^\+?[1-9][0-9]{7,14}$/.test(normalized)) return normalized.startsWith('+') ? normalized : `+${normalized}`;
  throw new BadRequestException({
    code: 'BOOKING_PHONE_FORMAT',
    message: 'Use an international phone number or an Egyptian mobile number',
  });
}

/**
 * True for a destination a messaging provider could actually reach. A booking whose patient erased their details
 * keeps a placeholder instead of a number, and nothing may try to message that placeholder.
 */
export function isDeliverablePhone(value: string | null | undefined): boolean {
  return typeof value === 'string' && /^\+?[1-9][0-9]{6,14}$/.test(value);
}
