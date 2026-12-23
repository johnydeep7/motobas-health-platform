'use client';

import { siteUrl } from './site';

/**
 * A calendar file for one appointment, built in the browser and handed to the phone or the desktop calendar.
 *
 * No third-party service, no account, no key: the patient presses the button and gets a standard `.ics` file that
 * Google Calendar, Apple Calendar, Outlook and Samsung Calendar all read. The times are the appointment's own instants
 * in UTC, so the event lands at the right hour whatever the calendar's timezone is.
 */
export type IcsEvent = {
  /** The booking's public reference: stable, so adding the same booking twice replaces the event instead of doubling it. */
  uid: string;
  start: Date;
  end: Date;
  summary: string;
  description?: string;
  location?: string;
};

/** RFC 5545 TEXT escaping: the four characters that would otherwise end a value or a line. */
export const escapeIcsText = (value: string) =>
  value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** `YYYYMMDDTHHMMSSZ`, the UTC form every calendar accepts without a VTIMEZONE block. */
export const icsUtc = (date: Date) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}${p(date.getUTCMonth() + 1)}${p(date.getUTCDate())}T${p(date.getUTCHours())}${p(date.getUTCMinutes())}${p(date.getUTCSeconds())}Z`;
};

/**
 * Fold a line to 75 octets, continuation lines starting with one space, as the format requires. Folding is done on
 * UTF-8 bytes, never inside a multi-byte character, so Arabic survives every calendar that reads the file.
 */
export function foldIcsLine(line: string): string {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;
  const out: string[] = [];
  let current = '';
  let bytes = 0;
  for (const char of line) {
    const size = encoder.encode(char).length;
    // 74 leaves room for the leading space of a continuation line.
    if (bytes + size > (out.length ? 74 : 75)) {
      out.push(current);
      current = '';
      bytes = 0;
    }
    current += char;
    bytes += size;
  }
  if (current) out.push(current);
  return out.join('\r\n ');
}

export function buildIcs(event: IcsEvent, now = new Date()): string {
  const host = (() => {
    try {
      return new URL(siteUrl()).host;
    } catch {
      return 'motobas-web.onrender.com';
    }
  })();
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Motobas//Booking//AR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${escapeIcsText(event.uid)}@${host}`,
    `DTSTAMP:${icsUtc(now)}`,
    `DTSTART:${icsUtc(event.start)}`,
    `DTEND:${icsUtc(event.end)}`,
    `SUMMARY:${escapeIcsText(event.summary)}`,
    ...(event.description ? [`DESCRIPTION:${escapeIcsText(event.description)}`] : []),
    ...(event.location ? [`LOCATION:${escapeIcsText(event.location)}`] : []),
    'STATUS:CONFIRMED',
    // Ten minutes before, which is the reminder most people actually want for a clinic visit.
    'BEGIN:VALARM',
    'TRIGGER:-PT60M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(event.summary)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}

/** Hands the file to the browser as a download. The name is the booking reference, so a patient can find it again. */
export function downloadIcs(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.ics') ? filename : `${filename}.ics`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoked on the next tick: revoking immediately can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
