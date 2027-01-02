import { AuditActorType } from '../generated/prisma/client';
import type { Prisma } from '../generated/prisma/client';

/**
 * What approving a self-registered facility does to the directory.
 *
 * A place that signs itself up gets an organisation, a branch and an owner account, but until this it had no
 * DirectoryListing, so it was invisible in /directory: a pharmacy could be approved and still not exist as far as a
 * patient browsing the directory was concerned. This runs inside the admin's approval, so the one decision that
 * publishes the facility is the one that lists it.
 *
 * Two things it deliberately does not do. It never takes over a listing that already belongs to another organisation,
 * and it never moves a place: no coordinate is written, because the owner did not give one and a guessed pin is worse
 * than none.
 */
export interface SignupListingOutcome {
  listingId: string;
  listingName: string;
  /** True when this approval created the listing; false when it linked a place that was already in the directory. */
  created: boolean;
  /** True when the listing was linked to the organisation by this approval. */
  linked: boolean;
}

export interface SignupListingActor {
  type: 'ADMIN' | 'SYSTEM';
  id: string;
}

/** The directory's own kind for each kind of facility an owner can register. */
const LISTING_KIND: Record<string, string> = {
  CLINIC: 'CLINIC',
  INDIVIDUAL_PRACTICE: 'DOCTOR',
  MEDICAL_COMPLEX: 'CLINIC',
  LABORATORY: 'LAB',
  RADIOLOGY: 'RADIOLOGY',
  PHARMACY: 'PHARMACY',
  HOSPITAL: 'HOSPITAL',
  OPTICS: 'OPTICS',
  MEDICAL_SUPPLIES: 'MEDICAL_SUPPLIES',
};

/**
 * The specialty the directory files a place under until someone says otherwise. A pharmacy, a lab and a radiology
 * centre are their own section in the directory; a clinic is not, so it is left as «تخصص غير محدد» rather than given a
 * specialty nobody chose - the admin sets the real one when he approves, and the panel can change it later.
 */
const DEFAULT_SPECIALTY: Record<string, string> = {
  PHARMACY: 'صيدلية',
  LABORATORY: 'معمل تحاليل',
  RADIOLOGY: 'أشعة',
  HOSPITAL: 'مستشفى',
  OPTICS: 'نظارات وبصريات',
  MEDICAL_SUPPLIES: 'مستلزمات طبية',
};
const UNKNOWN_SPECIALTY = 'تخصص غير محدد';

const ARABIC_MARKS = /[\u064B-\u065F\u0670\u06D6-\u06ED]/g;

/**
 * One comparison form for a place's name: no Arabic marks, one alef, one ya, ta-marbuta as ha, no Latin parenthetical
 * or punctuation, single spaces. «عيادة د. مني حسن سعد» and «عيادة د مني حسن سعد - طب الأطفال» fold to names that
 * start the same way, which is what the match below needs.
 */
export function foldPlaceName(value: string): string {
  return (value ?? '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(ARABIC_MARKS, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ىي]/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * True when two names are the same place as far as a directory can tell.
 *
 * Two ways, both conservative. Identical once folded. Or the longer one is the shorter one plus a line the writer put
 * after a separator - «عيادة د.مني حسن سعد» against «عيادة د.مني حسن سعد - طب الأطفال» - because that is how a
 * directory entry adds the specialty. A name that merely starts the same way, with the extra word running on
 * («صيدلية النور» against «صيدلية النور الحديثة», «معمل الفنار» against «معامل الفنار للتحاليل الطبية»), is a
 * different place and is never linked.
 */
export function samePlaceName(a: string, b: string): boolean {
  const x = foldPlaceName(a);
  const y = foldPlaceName(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const heads = (value: string): string[] => {
    const parts = value
      .split(/[-–—،,|/]+/)
      .map(foldPlaceName)
      .filter(Boolean);
    return parts.slice(1).map((_, i) => parts.slice(0, i + 1).join(' '));
  };
  return heads(a).includes(y) || heads(b).includes(x);
}

/**
 * Lists an approved facility in the directory, or links it to the place it already is. Returns null when there is
 * nothing to do: the facility is not verified, or a listing already belongs to it.
 */
export async function publishSignupListing(
  tx: Prisma.TransactionClient,
  organizationId: string,
  actor: SignupListingActor,
): Promise<SignupListingOutcome | null> {
  const org = await tx.organization.findUnique({
    where: { id: organizationId },
    select: {
      id: true,
      name: true,
      type: true,
      verificationStatus: true,
      specialtyAr: true,
      branches: {
        where: { isActive: true },
        orderBy: { name: 'asc' },
        take: 1,
        select: { id: true, addressLine: true, phone: true, village: { select: { nameAr: true } } },
      },
    },
  });
  if (!org || org.verificationStatus !== 'VERIFIED') return null;

  // One listing per facility: a second approval, or a place that was linked by a claim, is not listed again. A place
  // that was hidden when the facility was suspended comes back with it, because the same decision now says it is live.
  const already = await tx.directoryListing.findFirst({
    where: { organizationId },
    select: { id: true, nameAr: true, verificationStatus: true },
  });
  if (already) {
    if (already.verificationStatus === 'SUSPENDED') {
      await tx.directoryListing.update({
        where: { id: already.id },
        data: {
          verificationStatus: 'VERIFIED',
          verifiedAt: new Date(),
          verifiedBy: `${actor.type === 'ADMIN' ? 'admin' : 'system'}:${actor.id}`.slice(0, 60),
        },
      });
      await audit(tx, actor, 'DIRECTORY_LISTING_RESTORED_ON_APPROVAL', already.id, { organizationId, listingName: already.nameAr });
    }
    return { listingId: already.id, listingName: already.nameAr, created: false, linked: false };
  }

  const branch = org.branches[0];
  const villageNameAr = branch?.village.nameAr?.trim();
  if (!villageNameAr) return null; // a facility with no branch has no village to be listed in
  const kind = LISTING_KIND[org.type] ?? 'CLINIC';
  // What the owner chose when registering wins; a place that is its own section gets that section's name; a clinic
  // that did not choose stays honestly unknown rather than being given a specialty nobody picked.
  const specialtyAr = org.specialtyAr?.trim() || DEFAULT_SPECIALTY[org.type] || UNKNOWN_SPECIALTY;
  const verified = {
    verificationStatus: 'VERIFIED' as const,
    verifiedAt: new Date(),
    verifiedBy: `${actor.type === 'ADMIN' ? 'admin' : 'system'}:${actor.id}`.slice(0, 60),
  };
  const source = { tier: 'OWNER_SIGNUP', label: 'تسجيل صاحب المكان على ميعاد', retrievedAt: new Date().toISOString() };

  // The case that will actually happen: the place was already imported from public sources, and its owner has now
  // registered it. Link that place instead of adding the same pharmacy twice.
  const candidates = await tx.directoryListing.findMany({
    where: { villageNameAr, organizationId: null },
    select: { id: true, nameAr: true, phone: true, addressText: true, sources: true },
  });
  const match = candidates.find((c) => samePlaceName(c.nameAr, org.name));
  if (match) {
    const sources = Array.isArray(match.sources) ? match.sources : [];
    const updated = await tx.directoryListing.update({
      where: { id: match.id },
      data: {
        organizationId,
        // The place is this branch: a facility that signs up with one branch is that one, and naming it here is what
        // keeps a second branch added later from changing what this page answers.
        branchId: branch?.id ?? null,
        ...verified,
        // The owner's own registration fills what the public sources never had; nothing it does have is overwritten.
        ...(match.phone ? {} : branch?.phone ? { phone: branch.phone } : {}),
        ...(match.addressText ? {} : branch?.addressLine ? { addressText: branch.addressLine.slice(0, 300) } : {}),
        sources: [...sources, source],
      },
      select: { id: true, nameAr: true },
    });
    await audit(tx, actor, 'DIRECTORY_LISTING_LINKED_ON_SIGNUP', updated.id, {
      organizationId,
      listingName: updated.nameAr,
      matchedBy: 'NAME_AND_VILLAGE',
    });
    return { listingId: updated.id, listingName: updated.nameAr, created: false, linked: true };
  }

  const created = await tx.directoryListing.create({
    data: {
      // The listing belongs to the facility from its first row: without this the place page cannot offer its owner
      // the page, the card cannot read its photos or next slot, and a second approval would list the place again.
      organizationId,
      branchId: branch?.id ?? null,
      key: `signup-${kind.toLowerCase()}-${organizationId.slice(0, 8)}`,
      kind,
      nameAr: org.name.trim().slice(0, 200),
      specialtyAr,
      villageNameAr,
      addressText: branch?.addressLine?.trim().slice(0, 300) || null,
      phone: branch?.phone?.trim() || null,
      sources: [source],
      fieldStatus: {
        existence: 'SINGLE',
        addressText: branch?.addressLine?.trim() ? 'SINGLE' : 'MISSING',
        phone: branch?.phone?.trim() ? 'SINGLE' : 'MISSING',
      },
      ...verified,
    },
    select: { id: true, nameAr: true },
  });
  await audit(tx, actor, 'DIRECTORY_LISTING_CREATED_ON_SIGNUP', created.id, {
    organizationId,
    listingName: created.nameAr,
    kind,
    specialtyAr,
    villageNameAr,
  });
  return { listingId: created.id, listingName: created.nameAr, created: true, linked: true };
}

function audit(
  tx: Prisma.TransactionClient,
  actor: SignupListingActor,
  action: string,
  listingId: string,
  metadata: Record<string, unknown>,
) {
  return tx.auditLog.create({
    data: {
      actorType: actor.type === 'ADMIN' ? AuditActorType.ADMIN : AuditActorType.SYSTEM,
      action,
      entityType: 'DirectoryListing',
      entityId: listingId,
      metadata: metadata as Prisma.InputJsonValue,
    },
  });
}

/**
 * The other half of the same rule: a facility that is rejected or suspended stops being a place in the directory.
 *
 * Leaving the listing VERIFIED would show a patient a clinic that the platform has just said is not usable, with
 * nothing behind the page. Only the places this facility owns are touched, and only the ones that are live; an
 * imported place that was never verified keeps its own state for the admin to decide.
 */
export async function hideListingsForOrganization(
  tx: Prisma.TransactionClient,
  organizationId: string,
  actor: SignupListingActor,
  reason: string | null,
): Promise<number> {
  const live = await tx.directoryListing.findMany({
    where: { organizationId, verificationStatus: 'VERIFIED' },
    select: { id: true, nameAr: true },
  });
  for (const listing of live) {
    await tx.directoryListing.update({ where: { id: listing.id }, data: { verificationStatus: 'SUSPENDED' } });
    await tx.auditLog.create({
      data: {
        actorType: actor.type === 'ADMIN' ? AuditActorType.ADMIN : AuditActorType.SYSTEM,
        action: 'DIRECTORY_LISTING_HIDDEN_WITH_FACILITY',
        entityType: 'DirectoryListing',
        entityId: listing.id,
        reason: reason?.slice(0, 500) ?? null,
        metadata: { organizationId, listingName: listing.nameAr } as Prisma.InputJsonValue,
      },
    });
  }
  return live.length;
}
