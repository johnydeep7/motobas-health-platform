#!/usr/bin/env node
/**
 * Loads opening hours into directory listings from the CSV the directory pass produced.
 *
 * Only rows whose weekday cells hold a published time are written: a place whose cells are all empty keeps no hours,
 * and its page keeps saying the hours are unknown. Each written week carries the CSV's read date, so the page can
 * show when the hours were last checked at their source.
 *
 * Usage: DATABASE_URL=... node scripts/import-listing-hours.mjs <file.csv> [--dry-run]
 */
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../apps/api/dist/generated/prisma/client.js';

const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const CLOCK = /^([01]?\d|2[0-3]):([0-5]\d)$/;

/** Minimal CSV reader: the file is exported from a sheet, so quoted fields and a BOM are the only surprises. */
function parseCsv(text) {
  const rows = []; let row = []; let field = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false; } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (ch !== '\r') field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

/** Arabic names arrive with and without hamza/taa marbuta variants, so compare them in one canonical shape. */
const normalize = (value) => String(value ?? '')
  .replace(/[\u064B-\u0652\u0670]/g, '')
  .replace(/[أإآا]/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/ة/g, 'ه')
  .replace(/[^\p{L}\p{N}]/gu, '')
  .trim();

const digits = (value) => String(value ?? '').replace(/\D/g, '');

/** "08:00-01:00 / 17:00-22:00" -> stored windows, or a reason the cell cannot be stored. */
function parseDayCell(cell) {
  const windows = [];
  for (const part of String(cell ?? '').split('/').map((p) => p.trim()).filter(Boolean)) {
    const m = /^(\d{1,2}:\d{2})-(\d{1,2}:\d{2})$/.exec(part);
    if (!m) return { error: `cannot read "${part}"` };
    const opens = CLOCK.exec(m[1]); const closes = CLOCK.exec(m[2]);
    if (!opens || !closes) return { error: `cannot read "${part}"` };
    const opensAt = `${opens[1].padStart(2, '0')}:${opens[2]}`;
    const closesAt = `${closes[1].padStart(2, '0')}:${closes[2]}`;
    if (opensAt === closesAt) return { error: `"${part}" opens and closes at the same time` };
    // A published closing time before its opening time means the place closes after midnight; store that explicitly.
    const endsNextDay = closesAt < opensAt;
    if (endsNextDay && windows.length) return { error: 'a period past midnight must be the only one that day' };
    windows.push({ opensAt, closesAt, endsNextDay });
  }
  return { windows };
}

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const file = args.find((a) => !a.startsWith('--'));
if (!file) { console.error('usage: node scripts/import-listing-hours.mjs <file.csv> [--dry-run]'); process.exit(2); }
if (!process.env.DATABASE_URL) { console.error('DATABASE_URL is required'); process.exit(2); }

const table = parseCsv(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const header = table.shift();
const col = Object.fromEntries(header.map((name, i) => [name, i]));

const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const listings = await prisma.directoryListing.findMany({ select: { id: true, nameAr: true, phone: true } });
const byExactName = new Map(); const byNormalName = new Map();
for (const listing of listings) {
  if (!byExactName.has(listing.nameAr)) byExactName.set(listing.nameAr, []);
  byExactName.get(listing.nameAr).push(listing);
  const key = normalize(listing.nameAr);
  if (!byNormalName.has(key)) byNormalName.set(key, []);
  byNormalName.get(key).push(listing);
}

const summary = { csvRows: 0, withHours: 0, written: 0, storedRows: 0, withoutHours: 0, unmatched: [], ambiguous: [], badCells: [] };
for (const row of table) {
  if (!row.length || !String(row[col.name] ?? '').trim()) continue;
  summary.csvRows += 1;
  const name = String(row[col.name]).trim();
  const phone = digits(row[col.phone]);
  const cells = WEEKDAYS.map((day) => String(row[col[day]] ?? '').trim());
  if (!cells.some(Boolean)) { summary.withoutHours += 1; continue; }
  summary.withHours += 1;

  const exact = byExactName.get(name) ?? [];
  const candidates = exact.length ? exact : (byNormalName.get(normalize(name)) ?? []);
  const byPhone = candidates.length > 1 && phone ? candidates.filter((c) => digits(c.phone) === phone) : [];
  const match = byPhone.length === 1 ? byPhone : candidates;
  if (match.length === 0) { summary.unmatched.push({ name, phone }); continue; }
  if (match.length > 1) { summary.ambiguous.push({ name, phone, matches: match.map((m) => `${m.nameAr} / ${m.phone ?? '-'}`) }); continue; }
  const listing = match[0];

  const rows = []; let failed = null;
  cells.forEach((cell, weekday) => {
    if (!cell) return;
    const parsed = parseDayCell(cell);
    if (parsed.error) { failed = `${WEEKDAYS[weekday]}: ${parsed.error}`; return; }
    for (const window of parsed.windows) rows.push({ listingId: listing.id, weekday, isClosed: false, opensAt: window.opensAt, closesAt: window.closesAt, endsNextDay: window.endsNextDay });
  });
  if (failed) { summary.badCells.push({ name, reason: failed }); continue; }

  const readDate = String(row[col.hours_read_date] ?? '').trim();
  const checkedAt = /^\d{4}-\d{2}-\d{2}$/.test(readDate) ? new Date(`${readDate}T00:00:00Z`) : null;
  summary.written += 1; summary.storedRows += rows.length;
  if (dryRun) continue;
  await prisma.$transaction(async (tx) => {
    await tx.directoryListingHours.deleteMany({ where: { listingId: listing.id } });
    await tx.directoryListingHours.createMany({ data: rows });
    // The note is left as it is: the CSV's own notes describe where the hours came from, not something for patients.
    await tx.directoryListing.update({ where: { id: listing.id }, data: { hoursCheckedAt: checkedAt } });
  });
}

console.log(JSON.stringify({ dryRun, ...summary }, null, 2));
await prisma.$disconnect();
