/**
 * «التقارير»: the clinic's own numbers, counted from the visits it already holds.
 *
 * One booking is one row in, and every figure on the page comes from that same set of rows: the search, the age range and
 * the diagnosis tag narrow the rows once, and the counts, the breakdowns and the top lists are all computed over the
 * rows that survived. That is the whole point of this file - a page whose headline says «٤٢ زيارة» while its chart adds
 * up to ٣٧ is worse than no page.
 *
 * Three rules the code keeps:
 *   * Nothing is invented. A visit with no birth date counts as «غير محدد» in the age breakdown and is never dropped
 *     from the totals; a visit with no sex counts in «غير محدد» beside ذكور and إناث, and the page says so instead of
 *     presenting a total that looks complete.
 *   * A cancelled or no-show booking is not a visit, so it is out of every count here. The day report already answers
 *     «كام حجز النهاردة»; this page answers «مين جه وإيه اللي اتقال».
 *   * Cairo days and Cairo hours, the same calendar the day screen and the hourly report use, so the numbers on two
 *     screens never disagree about which day a visit fell on.
 */
import { cairoDayKey, cairoHour } from '../booking/booking-analytics';

/** A visit as the report reads it: the booking, the patient's two facts, and the label the doctor put on it. */
export type PatientReportRow = {
  bookingId: string;
  publicReference: string;
  patientName: string;
  /** The last three digits only: the report is a list of visits, not a second way to read a phone book. */
  phoneTail: string;
  status: string;
  at: Date;
  serviceName: string;
  doctorName: string | null;
  branchName: string;
  birthDate: Date | null;
  gender: 'MALE' | 'FEMALE' | null;
  diagnosisTag: string | null;
};

export type PatientReportFilters = {
  q: string | null;
  minAge: number | null;
  maxAge: number | null;
  tagId: string | null;
  tagName: string | null;
};

export type PatientReportWindow = { from: string; to: string };

const dayMs = 86_400_000;

/** Age in whole years on the report's last day, from calendar parts so a leap day cannot shift a birthday. */
export function ageOn(birthDate: Date | null, on: Date): number | null {
  if (!birthDate) return null;
  const key = cairoDayKey(on);
  const [y, m, d] = key.split('-').map(Number);
  let age = y - birthDate.getUTCFullYear();
  const beforeBirthday = m < birthDate.getUTCMonth() + 1 || (m === birthDate.getUTCMonth() + 1 && d < birthDate.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age >= 0 ? age : null;
}

/** The age bands the page offers, so a doctor reads «١٨–٣٥» rather than doing arithmetic on a chart. */
export const AGE_BANDS: Array<{ key: string; labelAr: string; min: number; max: number | null }> = [
  { key: '0-2', labelAr: 'أقل من ٣', min: 0, max: 2 },
  { key: '3-12', labelAr: '٣ – ١٢', min: 3, max: 12 },
  { key: '13-17', labelAr: '١٣ – ١٧', min: 13, max: 17 },
  { key: '18-35', labelAr: '١٨ – ٣٥', min: 18, max: 35 },
  { key: '36-60', labelAr: '٣٦ – ٦٠', min: 36, max: 60 },
  { key: '61+', labelAr: 'أكبر من ٦٠', min: 61, max: null },
];

export type PatientReport = {
  window: PatientReportWindow;
  filters: PatientReportFilters;
  /** How many visits the filters matched, and how many rows were read: the two differ only when the read was capped. */
  matched: number;
  truncated: boolean;
  totals: {
    visits: number;
    patients: number;
    /** Visits whose patient has no sex on file. Shown beside ذكور/إناث so the total is never read as complete. */
    genderUnknown: number;
    /** Visits whose patient has no birth date on file: they are in `visits` and outside every age band. */
    ageUnknown: number;
  };
  byGender: { male: number; female: number; unknown: number };
  byAge: Array<{ key: string; labelAr: string; visits: number }>;
  byMonth: Array<{ key: string; labelAr: string; visits: number }>;
  byDay: Array<{ key: string; visits: number }>;
  byWeek: Array<{ key: string; visits: number }>;
  byHour: Array<{ hour: number; visits: number }>;
  topServices: Array<{ name: string; visits: number }>;
  topDoctors: Array<{ name: string; visits: number }>;
  byTag: Array<{ name: string; visits: number }>;
  rows: Array<{
    bookingId: string;
    publicReference: string;
    patientName: string;
    phoneTail: string;
    at: string;
    serviceName: string;
    doctorName: string | null;
    branchName: string;
    age: number | null;
    gender: 'MALE' | 'FEMALE' | null;
    diagnosisTag: string | null;
  }>;
};

const MONTH_AR = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

const top = (counts: Map<string, number>, limit: number) =>
  [...counts.entries()]
    .map(([name, visits]) => ({ name, visits }))
    .sort((a, b) => b.visits - a.visits || a.name.localeCompare(b.name, 'ar'))
    .slice(0, limit);

/** The ISO week key (2026-W51), from the Cairo day, so a week never straddles two names. */
function weekKey(dayKey: string): string {
  const date = new Date(`${dayKey}T12:00:00Z`);
  const thursday = new Date(date.getTime() + (4 - ((date.getUTCDay() + 6) % 7)) * dayMs);
  const year = thursday.getUTCFullYear();
  const firstThursday = new Date(Date.UTC(year, 0, 4));
  const week = 1 + Math.round((thursday.getTime() - firstThursday.getTime() - 3 * dayMs) / (7 * dayMs));
  return `${year}-W${String(week).padStart(2, '0')}`;
}

/**
 * The whole page, from one set of rows.
 *
 * `rows` is already filtered (search, age range, tag) and already the visits that happened; this function counts them
 * and never reads anything else. `today` decides the age, so a test can hold the clock still.
 */
export function buildPatientReport(
  rows: PatientReportRow[],
  window: PatientReportWindow,
  filters: PatientReportFilters,
  today: Date,
  matched = rows.length,
  truncated = false,
): PatientReport {
  const visits = rows.length;
  const patients = new Set(rows.map((r) => r.patientName.trim() + '|' + r.phoneTail)).size;
  const byGender = { male: 0, female: 0, unknown: 0 };
  const byAge = AGE_BANDS.map((band) => ({ key: band.key, labelAr: band.labelAr, visits: 0 }));
  const byMonth = new Map<string, number>();
  const byDay = new Map<string, number>();
  const byWeek = new Map<string, number>();
  const byHour = Array.from({ length: 24 }, (_, hour) => ({ hour, visits: 0 }));
  const serviceCounts = new Map<string, number>();
  const doctorCounts = new Map<string, number>();
  const tagCounts = new Map<string, number>();
  let ageUnknown = 0;

  for (const row of rows) {
    if (row.gender === 'MALE') byGender.male++;
    else if (row.gender === 'FEMALE') byGender.female++;
    else byGender.unknown++;

    const age = ageOn(row.birthDate, today);
    if (age === null) ageUnknown++;
    else {
      const band = AGE_BANDS.findIndex((b) => age >= b.min && (b.max === null || age <= b.max));
      if (band >= 0) byAge[band].visits++;
    }

    const day = cairoDayKey(row.at);
    byDay.set(day, (byDay.get(day) ?? 0) + 1);
    byWeek.set(weekKey(day), (byWeek.get(weekKey(day)) ?? 0) + 1);
    const monthKey = day.slice(0, 7);
    byMonth.set(monthKey, (byMonth.get(monthKey) ?? 0) + 1);
    byHour[cairoHour(row.at)].visits++;

    serviceCounts.set(row.serviceName, (serviceCounts.get(row.serviceName) ?? 0) + 1);
    if (row.doctorName) doctorCounts.set(row.doctorName, (doctorCounts.get(row.doctorName) ?? 0) + 1);
    if (row.diagnosisTag) tagCounts.set(row.diagnosisTag, (tagCounts.get(row.diagnosisTag) ?? 0) + 1);
  }

  return {
    window,
    filters,
    matched,
    truncated,
    totals: { visits, patients, genderUnknown: byGender.unknown, ageUnknown },
    byGender,
    byAge,
    // Months newest first, the way a clinic reads its own year.
    byMonth: [...byMonth.entries()]
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .map(([key, n]) => ({ key, labelAr: `${MONTH_AR[Number(key.slice(5, 7)) - 1] ?? ''} ${key.slice(0, 4)}`, visits: n })),
    byDay: [...byDay.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([key, n]) => ({ key, visits: n })),
    byWeek: [...byWeek.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([key, n]) => ({ key, visits: n })),
    byHour,
    topServices: top(serviceCounts, 8),
    topDoctors: top(doctorCounts, 8),
    byTag: top(tagCounts, 10),
    rows: rows
      .slice()
      .sort((a, b) => b.at.getTime() - a.at.getTime())
      .map((row) => ({
        bookingId: row.bookingId,
        publicReference: row.publicReference,
        patientName: row.patientName,
        phoneTail: row.phoneTail,
        at: row.at.toISOString(),
        serviceName: row.serviceName,
        doctorName: row.doctorName,
        branchName: row.branchName,
        age: ageOn(row.birthDate, today),
        gender: row.gender,
        diagnosisTag: row.diagnosisTag,
      })),
  };
}
