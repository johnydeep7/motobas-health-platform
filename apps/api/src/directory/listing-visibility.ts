import { Prisma, VerificationStatus } from '../generated/prisma/client';

/**
 * The one rule for which places the public pages may show. Every public read goes through it — the directory list, a
 * village page, the speciality index, the home page, the featured strip and a place's own page — so the owner's switch
 * cannot mean one thing in the list and another on the map.
 *
 * `isPublished` is that switch, and nothing else decides publication.
 *
 * `DIRECTORY_SHOW_UNVERIFIED=false` is the older, deployment-level rule: it keeps places gathered from public sources
 * off the site until someone confirms them. It still applies on top of the switch, so an owner who has that flag set
 * gets both answers honoured.
 */
export function publicListingWhere(): Prisma.DirectoryListingWhereInput {
  const includeUnverified = process.env.DIRECTORY_SHOW_UNVERIFIED !== 'false';
  return {
    isPublished: true,
    ...(includeUnverified ? {} : { verificationStatus: VerificationStatus.VERIFIED }),
  };
}
