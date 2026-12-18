import { Prisma, VerificationStatus } from '../generated/prisma/client';

/**
 * The one rule for which places the public pages may show. Every public read goes through it — the directory list, a
 * village page, the speciality index, the home page, the featured strip and a place's own page — so the owner's switch
 * cannot mean one thing in the list and another on the map.
 *
 * `isPublished` is that switch. Two things can still hold a place back, and both are deliberate:
 *
 * - A place the owner rejected, suspended, or is still reviewing (`PENDING`) is never public, whatever the switch says.
 *   A rejection is a stronger statement than "hidden", and it must not be undone by a switch that was left on. The panel
 *   puts such a place back online by clearing the review state first, and it says so in the audit log.
 * - `DIRECTORY_SHOW_UNVERIFIED=false` is the older, deployment-level rule: it keeps places gathered from public sources
 *   off the site until someone confirms them.
 */
export function publicListingWhere(): Prisma.DirectoryListingWhereInput {
  const includeUnverified = process.env.DIRECTORY_SHOW_UNVERIFIED !== 'false';
  return {
    isPublished: true,
    verificationStatus: includeUnverified
      ? { in: [VerificationStatus.VERIFIED, VerificationStatus.UNVERIFIED] }
      : VerificationStatus.VERIFIED,
  };
}
