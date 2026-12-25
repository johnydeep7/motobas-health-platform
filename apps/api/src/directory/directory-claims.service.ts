import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditActorType, DirectoryClaimStatus, VerificationStatus } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { getRateStore } from '../common/rate-limit';
import { isDeliverablePhone, normalizePhone } from '../booking/phone';
import { hashIp } from '../common/security-events';

/** What a person sends when they say the place is theirs. */
export type ClaimInput = { name: string; phone: string; message?: string };

/**
 * «أنا صاحب المكان»: a person says a place in the directory is theirs, and the owner decides.
 *
 * This is the light way in: a name, a phone number and a word, no account and no password. It writes the same
 * `directory_claims` row the clinic sign-up writes, so it lands in the queue the owner already reviews, and it changes
 * nothing about the place: nothing is handed over, and the page keeps publishing exactly as it was, until he approves.
 */
@Injectable()
export class DirectoryClaimsService {
  constructor(private readonly prisma: PrismaService) {}

  async submit(listingId: string, input: ClaimInput, clientIp: string) {
    const listing = await this.prisma.directoryListing.findUnique({
      where: { id: listingId },
      select: { id: true, nameAr: true, phone: true, specialtyAr: true, verificationStatus: true },
    });
    if (!listing || listing.verificationStatus === VerificationStatus.REJECTED)
      throw new NotFoundException({ code: 'DIRECTORY_PLACE_NOT_FOUND', message: 'Place not found' });
    const name = (input.name ?? '').trim();
    if (name.length < 2 || name.length > 120) throw new BadRequestException({ messageAr: 'اكتب اسمك.' });
    // normalizePhone also rejects a number that is not a real shape; both answers say the same thing to the patient.
    let phone: string;
    try {
      phone = normalizePhone((input.phone ?? '').trim());
    } catch {
      throw new BadRequestException({ messageAr: 'اكتب رقم موبايل صحيح.' });
    }
    if (!isDeliverablePhone(phone)) throw new BadRequestException({ messageAr: 'اكتب رقم موبايل صحيح.' });
    // A salted hash (common/security-events), not a digest of the address: an IPv4 address has four billion values, so
    // a plain digest is the address to anyone holding the table. This one still tells one sender from another, which is
    // all the column was for.
    const ipHash = hashIp(clientIp || 'unknown');
    // A person who taps it five times in an hour is not five claims.
    const { count } = await getRateStore((m) => console.warn(m)).hit(`directory-claim:${ipHash}`, 60 * 60_000);
    if (count > 5) throw new BadRequestException('محاولات كتير. جرّب بعد شوية.');
    const open = await this.prisma.directoryClaim.findFirst({
      where: { listingId, status: DirectoryClaimStatus.PENDING },
      select: { id: true },
    });
    if (open)
      return { status: 'ALREADY_PENDING' as const, messageAr: 'في طلب للمكان ده مستلم وبيتراجع. لو انت اللي بعته، استنى مكالمتنا.' };
    const claim = await this.prisma.directoryClaim.create({
      data: {
        listingId,
        contactName: name,
        contactPhone: phone,
        message: (input.message ?? '').trim().slice(0, 600) || null,
        submittedPlacePhone: listing.phone ?? null,
        specialtyAr: listing.specialtyAr,
        ipHash,
      },
      select: { id: true },
    });
    await this.prisma.auditLog.create({
      data: {
        action: 'DIRECTORY_CLAIM_SUBMITTED',
        entityType: 'DirectoryListing',
        entityId: listingId,
        actorType: AuditActorType.SYSTEM,
        metadata: { claimId: claim.id, listingName: listing.nameAr },
      },
    });
    return { status: 'RECEIVED' as const, messageAr: 'وصلنا طلبك. هنشوف المكان ده فعلًا بتاعك ونتواصل معاك على الرقم اللي كتبته.' };
  }

  /** The owner's decision on a claim that has no account behind it yet: it records who he spoke to, and when. */
  async decide(adminId: string, claimId: string, approve: boolean, note?: string) {
    const claim = await this.prisma.directoryClaim.findUnique({
      where: { id: claimId },
      select: { id: true, status: true, listingId: true, organizationId: true },
    });
    if (!claim) throw new NotFoundException({ code: 'DIRECTORY_CLAIM_NOT_FOUND', message: 'Claim not found' });
    if (claim.status !== DirectoryClaimStatus.PENDING) throw new BadRequestException('الطلب ده اتقرر قبل كده.');
    const saved = await this.prisma.directoryClaim.update({
      where: { id: claimId },
      data: {
        status: approve ? DirectoryClaimStatus.APPROVED : DirectoryClaimStatus.REJECTED,
        decidedBy: adminId,
        decidedAt: new Date(),
        message: undefined,
      },
      select: { id: true, status: true, decidedAt: true },
    });
    await this.prisma.auditLog.create({
      data: {
        action: approve ? 'DIRECTORY_CLAIM_APPROVED' : 'DIRECTORY_CLAIM_REJECTED',
        entityType: 'DirectoryListing',
        entityId: claim.listingId,
        actorType: AuditActorType.ADMIN,
        metadata: { claimId, platformAdminId: adminId, note: (note ?? '').slice(0, 200) },
      },
    });
    return saved;
  }
}
