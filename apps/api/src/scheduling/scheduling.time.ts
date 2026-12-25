import { BadRequestException } from '@nestjs/common';
export const BUSINESS_TIME_ZONE = 'Africa/Cairo';

export function parseLocalDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new BadRequestException({ code: 'SCHEDULE_DATE_FORMAT', message: 'Date must use YYYY-MM-DD format' });
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.toISOString().slice(0, 10) !== value)
    throw new BadRequestException({ code: 'SCHEDULE_INVALID_DATE', message: 'Invalid calendar date' });
  return date;
}

export function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

export function weekdayOf(date: Date): number {
  return date.getUTCDay();
}

export function localDateTimeToUtc(date: string, time: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const desired = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let guess = desired;
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  for (let i = 0; i < 3; i++) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(guess)).map((p) => [p.type, p.value]));
    const represented = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    );
    const delta = desired - represented;
    if (delta === 0) break;
    guess += delta;
  }
  const result = new Date(guess);
  const check = formatter.formatToParts(result);
  const parts = Object.fromEntries(check.map((p) => [p.type, p.value]));
  if (
    Number(parts.year) !== year ||
    Number(parts.month) !== month ||
    Number(parts.day) !== day ||
    Number(parts.hour) !== hour ||
    Number(parts.minute) !== minute
  ) {
    throw new BadRequestException({ code: 'SCHEDULE_TIME_NOT_IN_ZONE', message: 'Local time does not exist in the configured timezone' });
  }
  return result;
}

export function minutesOfDay(value: string): number {
  const [hour, minute] = value.split(':').map(Number);
  return hour * 60 + minute;
}
