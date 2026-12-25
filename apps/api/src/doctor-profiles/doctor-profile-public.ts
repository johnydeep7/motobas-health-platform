import { Prisma, VerificationStatus } from '../generated/prisma/client';

/** Verification and public-page publication are separate: hiding a profile never disables a booking. */
export const publicDoctorWhere = {
  publicProfileEnabled: true,
  verification: VerificationStatus.VERIFIED,
} satisfies Prisma.DoctorProfileWhereInput;

export const publicDoctorSummary = {
  id: true,
  fullName: true,
  /// Whether his page carries a video, for the mark on a search result card. One row, not the video itself.
  videos: { where: { isVisible: true }, select: { id: true }, take: 1 },
  specialties: {
    where: { specialty: { isActive: true } },
    orderBy: { specialty: { sortOrder: 'asc' } },
    select: { specialty: { select: { nameAr: true } } },
  },
} satisfies Prisma.DoctorProfileSelect;

type SummaryRow = Prisma.DoctorProfileGetPayload<{ select: typeof publicDoctorSummary }>;
/** `videosOn` is the owner's switch: while «فيديوهات الأطباء» is off, no card claims a video it will not show. */
export const doctorSummary = (row: SummaryRow, videosOn = false) => ({
  id: row.id,
  fullName: row.fullName,
  specialties: row.specialties.map((x) => x.specialty.nameAr),
  hasVideo: videosOn && row.videos.length > 0,
});

/** Do not put hidden rows or their content in a public response, including server-rendered props. */
export function visibleRows<T>(value: Prisma.JsonValue): T[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row) => {
    if (!row || typeof row !== 'object' || Array.isArray(row) || row.isVisible !== true) return [];
    const { isVisible: _, ...publicRow } = row;
    return [publicRow as T];
  });
}
