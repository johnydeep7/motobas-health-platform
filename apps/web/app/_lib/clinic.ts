// Shared helpers for the public clinic page and the service page. Everything here works from data the clinic
// gave us; nothing is filled in by default.

export const WEEKDAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export type HourBlock = { weekday: number; opensAt: string; closesAt: string };

/** Weekday index in Cairo (0 = Sunday). One implementation, in _lib/cairo.ts. */
export { cairoWeekday } from './cairo';

/** The clock and the block label are shared with the phone, so both read a time the same way. */
export { blockLabel, formatClock } from '../../../../packages/contracts/src/facility';

/** The blocks of one weekday, in the order the clinic entered them. */
export function hoursForDay(hours: HourBlock[], weekday: number): HourBlock[] {
  return hours.filter((h) => h.weekday === weekday);
}

/** OpenStreetMap's own embed page: free, no key, and it carries its attribution inside the frame. */
export function osmEmbedUrl(lat: number, lng: number): string {
  const d = 0.006;
  const bbox = [lng - d, lat - d / 1.5, lng + d, lat + d / 1.5].map((n) => n.toFixed(5)).join('%2C');
  // «locale=ar» is how the embed asks OpenStreetMap for its own words in Arabic. The map data and its
  // attribution are untouched, and an embed that ignores the parameter simply stays in English.
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat}%2C${lng}&locale=ar`;
}

/** Opens the exact point in whichever map app the visitor has. */
export function mapLink(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat}%2C${lng}`;
}

/** No coordinates yet: search by the address text the clinic gave, instead of inventing a point. */
export function addressMapLink(name: string, address: string, village: string): string {
  return 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(`${name} ${address} ${village} مطوبس`);
}

export function whatsappShareLink(text: string): string {
  return 'https://wa.me/?text=' + encodeURIComponent(text);
}

/** Stored numbers come in local (01004419520) and international (+20 10 04419520) forms; both must dial and match WhatsApp. */
export function phoneLocal(phone: string): string {
  const d = phone.replace(/\D/g, '');
  if (d.startsWith('0020')) return '0' + d.slice(4);
  if (d.startsWith('20') && d.length === 12) return '0' + d.slice(2);
  return d;
}
/**
 * The same local number in one shape everywhere: «0100 441 9520» for a mobile and «047 272 1221» for a landline.
 * A number that does not match a known length is printed as it is stored rather than regrouped into a wrong one.
 */
export function phoneDisplay(phone: string): string {
  const local = phoneLocal(phone);
  if (local.length === 11 && local.startsWith('01')) return `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}`;
  if (local.length === 10 && local.startsWith('0')) return `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
  if (local.length === 9 && local.startsWith('0')) return `${local.slice(0, 2)} ${local.slice(2, 5)} ${local.slice(5)}`;
  return local;
}
export const phoneTel = (phone: string) => 'tel:+20' + phoneLocal(phone).replace(/^0/, '');
export const phoneIsMobile = (phone: string) => /^01[0125]\d{8}$/.test(phoneLocal(phone));
export const phoneWa = (phone: string) => 'https://wa.me/20' + phoneLocal(phone).replace(/^0/, '');

/** A WhatsApp chat with this phone and the message already typed, so reception sends a reminder in one tap. */
export function whatsappTo(phone: string, text: string): string {
  return phoneWa(phone) + '?text=' + encodeURIComponent(text);
}

/**
 * One address line with nothing said twice. A clinic often types the village into its address line, and the page adds
 * the village and the centre after it, so the visitor reads "مطوبس، مركز مطوبس" twice. The line is split into its own
 * pieces and a piece already said is dropped; spelling differences (أ/ا, ة/ه, ى/ي) do not hide the repeat.
 */
export function joinAddress(parts: Array<string | null | undefined>): string {
  const fold = (value: string) =>
    value
      .replace(/[\u064B-\u065F\u0670]/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه')
      .replace(/\s+/g, ' ')
      .trim();
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const raw of parts) {
    for (const piece of (raw ?? '').split(/[،,]/)) {
      const part = piece.trim();
      if (!part) continue;
      const folded = fold(part);
      if (!folded || seen.has(folded)) continue;
      seen.add(folded);
      kept.push(part);
    }
  }
  return kept.join('، ');
}
