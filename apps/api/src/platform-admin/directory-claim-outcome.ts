import { AuditActorType } from '../generated/prisma/client';
import type { Prisma } from '../generated/prisma/client';

/**
 * What approving or rejecting an organisation does to the place it claimed.
 *
 * A claim already created the organisation, its branch and its owner account (the same rows a clinic sign-up makes),
 * so the only work left is the part a person must decide: tie the place to that organisation, fill a phone number the
 * place never had, and close the claim. It runs inside the admin's own status change, so the existing review action is
 * the only approval there is and no second queue can disagree with it.
 */
export interface ClaimOutcome {
  listingId: string;
  listingName: string;
  /** True when this approval is what linked the place to the organisation. */
  linked: boolean;
  /** True when the place had no phone number and the claimant's number was written to it. */
  phoneFilled: boolean;
}

export interface ClaimActor {
  type: 'ADMIN' | 'SYSTEM';
  id: string;
  reason?: string | null;
}

/** A phone the claimant typed is only used when the place has none, and only if it still looks like a number. */
function usablePhone(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return /^\+?[0-9][0-9\s()-]{5,19}$/.test(trimmed) ? trimmed : null;
}

export async function settleDirectoryClaim(
  tx: Prisma.TransactionClient,
  organizationId: string,
  decision: 'VERIFIED' | 'REJECTED',
  actor: ClaimActor,
): Promise<ClaimOutcome | null> {
  const claim = await tx.directoryClaim.findFirst({
    where: { organizationId, status: 'PENDING' },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      submittedPlacePhone: true,
      listing: { select: { id: true, nameAr: true, phone: true, organizationId: true } },
    },
  });
  if (!claim) return null;

  let linked = false;
  let phoneFilled = false;
  if (decision === 'VERIFIED') {
    // A place already linked to another organisation is never taken over by this approval: the admin can unlink it
    // first, and the claim is still closed so nothing stays half-approved.
    if (claim.listing.organizationId === null) {
      const phone = claim.listing.phone ?? usablePhone(claim.submittedPlacePhone);
      // The branch the claim's own sign-up created, so the place answers with that branch's services and times. A
      // facility with one branch is the usual case; where there are several the first by name is the one the
      // registration made for this place.
      const branch = await tx.branch.findFirst({
        where: { organizationId, isActive: true },
        orderBy: { name: 'asc' },
        select: { id: true },
      });
      await tx.directoryListing.update({
        where: { id: claim.listing.id },
        data: { organizationId, branchId: branch?.id ?? null, ...(phone && !claim.listing.phone ? { phone } : {}) },
      });
      linked = true;
      phoneFilled = Boolean(phone && !claim.listing.phone);
    }
  }

  await tx.directoryClaim.update({
    where: { id: claim.id },
    data: {
      status: decision === 'VERIFIED' ? 'APPROVED' : 'REJECTED',
      decidedAt: new Date(),
      decidedBy: actor.id,
    },
  });
  await tx.auditLog.create({
    data: {
      actorType: actor.type === 'ADMIN' ? AuditActorType.ADMIN : AuditActorType.SYSTEM,
      action: decision === 'VERIFIED' ? 'DIRECTORY_CLAIM_APPROVED' : 'DIRECTORY_CLAIM_REJECTED',
      entityType: 'DirectoryListing',
      entityId: claim.listing.id,
      reason: actor.reason?.trim() || null,
      metadata: {
        claimId: claim.id,
        organizationId,
        listingName: claim.listing.nameAr,
        linked,
        phoneFilled,
        ...(actor.type === 'ADMIN' ? { platformAdminId: actor.id } : {}),
      },
    },
  });
  return { listingId: claim.listing.id, listingName: claim.listing.nameAr, linked, phoneFilled };
}
