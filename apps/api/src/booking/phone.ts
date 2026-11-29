import { BadRequestException } from '@nestjs/common';

export function normalizePhone(value: string): string {
  const normalized = value.replace(/[\s()-]/g, '');
  if (/^01[0125][0-9]{8}$/.test(normalized)) return `+20${normalized.slice(1)}`;
  if (/^\+?[1-9][0-9]{7,14}$/.test(normalized)) return normalized.startsWith('+') ? normalized : `+${normalized}`;
  throw new BadRequestException('Use an international phone number or an Egyptian mobile number');
}
