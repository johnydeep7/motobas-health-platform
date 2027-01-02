import { BadRequestException, Body, ConflictException, Controller, Header, HttpCode, Post, Req } from '@nestjs/common';
import { looksLikeCode } from '../common/name-guard';
import type { Request } from 'express';
import { IsEnum, IsString, IsUUID, Length, Matches, MaxLength, IsOptional } from 'class-validator';
import * as argon2 from 'argon2';
import { AuditActorType, MembershipRole, MembershipStatus, OrganizationType } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ClinicLimitsService } from '../common/clinic-limits.service';
import { normalizePhone } from '../booking/phone';
import { clientIp } from '../common/client-ip';
import { hashIp } from '../common/security-events';
import { PlatformRulesService } from '../platform-rules/platform-rules.service';

/**
 * Shape check for an email identifier: exactly one "@", text on both sides, a dot inside the domain
 * with at least one character after it, and no whitespace. Written with index lookups instead of one
 * backtracking pattern so a hostile 254-character identifier cannot make it super-linear (Sonar S8786).
 */
function isEmailAddress(value: string): boolean {
  if (/\s/.test(value)) return false;
  const at = value.indexOf('@');
  if (at < 1 || at !== value.lastIndexOf('@')) return false;
  const domain = value.slice(at + 1);
  const dot = domain.indexOf('.');
  return dot >= 1 && dot <= domain.length - 2;
}

export class ClinicSignupDto {
  @IsString() @Length(2, 120) ownerName!: string;
  @IsString() @Length(5, 254) identifier!: string; // email or mobile number
  @IsString() @Length(12, 128) password!: string;
  @IsString() @Length(2, 180) clinicName!: string;
  @IsEnum(OrganizationType) type!: OrganizationType;
  @IsUUID() villageId!: string;
  @IsString() @Length(3, 300) addressLine!: string;
  @IsOptional() @IsString() @Matches(/^\+?[0-9]{7,20}$/) phone?: string;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
  /**
   * Set when the person is claiming an existing directory place instead of opening a new one. The place's own page
   * sends it, and the request then also records who asked for that page and why.
   */
  @IsOptional() @IsUUID() directoryListingId?: string;
  /**
   * The section the place belongs to, in the directory's own words: the one the owner picked on the sign-up form (a
   * clinic needs it to land in a real specialty instead of «تخصص غير محدد»), and the one the place page showed when
   * the request is a claim, stored so a later edit cannot rewrite what was claimed.
   */
  @IsOptional() @IsString() @MaxLength(120) specialtyAr?: string;
  /** A note for the admin who reviews the claim. */
  @IsOptional() @IsString() @MaxLength(600) claimMessage?: string;
}

/**
 * A clinic owner registers without help. Everything created is UNVERIFIED/PENDING: the clinic is invisible to the public
 * and its services stay inactive until a platform admin reviews it. Rate limited per visitor in main.ts.
 *
 * The same endpoint carries a claim on an existing directory place (`directoryListingId`): it creates the identical
 * pending organisation and owner account, plus one row saying which place was claimed. Approving that organisation in
 * the admin panel is what links the place to it, so there is one review queue and one approval, not two.
 */
@Controller('public/clinic-signup')
export class ClinicSignupController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: ClinicLimitsService,
    private readonly rules: PlatformRulesService,
  ) {}

  @Post()
  @HttpCode(201)
  @Header('Cache-Control', 'no-store')
  async signup(@Body() dto: ClinicSignupDto, @Req() req: Request) {
    const id = dto.identifier.trim();
    const isEmail = id.includes('@');
    if (isEmail && !isEmailAddress(id)) throw new BadRequestException({ code: 'SIGNUP_INVALID_EMAIL', message: 'Invalid email' });
    const email = isEmail ? id.toLowerCase() : undefined;
    if (!isEmail) normalizePhone(id); // validates the format; stored as typed because login matches the exact text
    const phone = isEmail ? undefined : id.replace(/[\s()-]/g, '');
    if (/^\s|\s$/.test(dto.password) || !/[0-9]/.test(dto.password) || !/[^0-9]/.test(dto.password))
      throw new BadRequestException({ code: 'SIGNUP_WEAK_PASSWORD', message: 'Password must mix letters and digits' });
    const village = await this.prisma.village.findUnique({ where: { id: dto.villageId }, select: { id: true } });
    if (!village) throw new BadRequestException({ code: 'SIGNUP_UNKNOWN_VILLAGE', message: 'Unknown village' });
    // The owner's section, written the way the directory writes it when the directory knows it. An unknown label is
    // kept as typed rather than refused: the claim flow sends the place's own label, and the admin sees it either way.
    let specialtyAr: string | null = null;
    if (dto.specialtyAr?.trim()) {
      const wanted = dto.specialtyAr.trim();
      // A key sent as the section would reach the directory as «تخصص am7b78d7aa», so it is refused here.
      if (looksLikeCode(wanted))
        throw new BadRequestException({ code: 'SPECIALTY_NAME_LOOKS_LIKE_CODE', message: 'A specialty name must be a name, not a code' });
      const known = await this.prisma.specialty.findFirst({ where: { nameAr: wanted }, select: { nameAr: true } });
      specialtyAr = known?.nameAr ?? wanted;
    }
    const exists = await this.prisma.user.findFirst({ where: email ? { email } : { phone }, select: { id: true } });
    if (exists)
      throw new ConflictException({
        message: 'This email or phone already has an account',
        messageAr: 'الإيميل أو الموبايل ده مسجل قبل كده. لو عندك حساب، ادخل من صفحة الموظفين.',
      });

    // A claimed place must still be claimable: it exists, nobody owns it, and no other claim is open on it. The
    // database also holds a partial unique index on open claims, so two simultaneous requests cannot both win.
    const claimed = dto.directoryListingId
      ? await this.prisma.directoryListing.findUnique({
          where: { id: dto.directoryListingId },
          select: { id: true, nameAr: true, organizationId: true },
        })
      : null;
    if (dto.directoryListingId && !claimed) throw new BadRequestException({ code: 'SIGNUP_UNKNOWN_PLACE', message: 'Unknown place' });
    if (claimed?.organizationId)
      throw new ConflictException({ message: 'This place already has an owner', messageAr: 'المكان ده عنده صفحة بتُدار بالفعل من صاحبه.' });
    if (claimed) {
      const open = await this.prisma.directoryClaim.findFirst({
        where: { listingId: claimed.id, status: 'PENDING' },
        select: { id: true },
      });
      if (open)
        throw new ConflictException({
          message: 'A claim for this place is already under review',
          messageAr: 'فيه طلب استلام للمكان ده تحت المراجعة بالفعل. الإدارة هترد على صاحبه.',
        });
    }

    const passwordHash = await argon2.hash(dto.password);
    // «المنشأة الجديدة تبدأ إزاي»: read from «قواعد المنصة» instead of being written here, so the owner decides in
    // «المنشآت والفروع» whether a new facility books directly or takes requests. Direct booking is the promise «ميعاد»
    // makes: the patient picks a published time and leaves with a confirmed appointment. Until the clinic publishes
    // working hours its services have no time to offer, and the patient gets «اطلب حجز» instead of a phone number, so
    // nothing is lost in the first hour either. The owner can still choose a mode per service, and the platform admin
    // can flip a whole facility with «قبول الحجز».
    const bookingAcceptance = await this.rules.newFacilityBookingAcceptance();
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({ data: { email, phone, passwordHash, displayName: dto.ownerName.trim(), status: 'ACTIVE' } });
        const org = await tx.organization.create({
          data: {
            name: dto.clinicName.trim(),
            type: dto.type,
            verificationStatus: 'PENDING',
            specialtyAr,
            bookingAcceptance,
          },
        });
        // «حدود الباقة»: the first branch of a brand-new clinic. A new row has no stage, so this passes; it is here so
        // the signup path is guarded by the same rule as every other path rather than by a promise that it is safe.
        await this.limits.assertBranchAllowed(org.id, tx);
        await this.limits.assertStaffAllowed(org.id, tx);
        await tx.branch.create({
          data: {
            organizationId: org.id,
            villageId: dto.villageId,
            name: dto.clinicName.trim(),
            addressLine: dto.addressLine.trim(),
            phone: dto.phone,
          },
        });
        await tx.organizationMembership.create({
          data: { userId: user.id, organizationId: org.id, role: MembershipRole.OWNER, status: MembershipStatus.ACTIVE },
        });
        await tx.auditLog.create({
          data: {
            actorUserId: user.id,
            actorType: AuditActorType.USER,
            action: 'CLINIC_SELF_SIGNUP',
            entityType: 'Organization',
            entityId: org.id,
            reason: dto.note?.trim() || null,
          },
        });
        if (claimed) {
          await tx.directoryClaim.create({
            data: {
              listingId: claimed.id,
              organizationId: org.id,
              userId: user.id,
              contactName: dto.ownerName.trim(),
              contactPhone: phone ?? null,
              contactEmail: email ?? null,
              submittedPlacePhone: dto.phone?.trim() || null,
              specialtyAr: dto.specialtyAr?.trim() || null,
              message: dto.claimMessage?.trim() || null,
              ipHash: hashIp(clientIp(req)),
            },
          });
          await tx.auditLog.create({
            data: {
              actorUserId: user.id,
              actorType: AuditActorType.USER,
              action: 'DIRECTORY_CLAIM_SUBMITTED',
              entityType: 'DirectoryListing',
              entityId: claimed.id,
              metadata: { organizationId: org.id, listingName: claimed.nameAr },
            },
          });
        }
        return { organizationId: org.id, claim: Boolean(claimed) };
      });
      return { ok: true, ...result, status: 'PENDING_REVIEW' };
    } catch (error) {
      // The open-claim index lost the race, or the account was created by a simultaneous request.
      if ((error as { code?: string }).code === 'P2002')
        throw new ConflictException({
          message: 'A claim for this place is already under review',
          messageAr: 'فيه طلب استلام للمكان ده تحت المراجعة بالفعل. الإدارة هترد على صاحبه.',
        });
      throw error;
    }
  }
}
