import { BadRequestException, Body, ConflictException, Controller, Header, HttpCode, Post } from '@nestjs/common';
import { IsEnum, IsString, IsUUID, Length, Matches, MaxLength, IsOptional } from 'class-validator';
import * as argon2 from 'argon2';
import { AuditActorType, MembershipRole, MembershipStatus, OrganizationType } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { normalizePhone } from '../booking/phone';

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
}

/**
 * A clinic owner registers without help. Everything created is UNVERIFIED/PENDING: the clinic is invisible to the public
 * and its services stay inactive until a platform admin reviews it. Rate limited per visitor in main.ts.
 */
@Controller('public/clinic-signup')
export class ClinicSignupController {
  constructor(private readonly prisma: PrismaService) {}

  @Post()
  @HttpCode(201)
  @Header('Cache-Control', 'no-store')
  async signup(@Body() dto: ClinicSignupDto) {
    const id = dto.identifier.trim();
    const isEmail = id.includes('@');
    if (isEmail && !isEmailAddress(id)) throw new BadRequestException('Invalid email');
    const email = isEmail ? id.toLowerCase() : undefined;
    if (!isEmail) normalizePhone(id); // validates the format; stored as typed because login matches the exact text
    const phone = isEmail ? undefined : id.replace(/[\s()-]/g, '');
    if (/^\s|\s$/.test(dto.password) || !/[0-9]/.test(dto.password) || !/[^0-9]/.test(dto.password)) throw new BadRequestException('Password must mix letters and digits');
    const village = await this.prisma.village.findUnique({ where: { id: dto.villageId }, select: { id: true } });
    if (!village) throw new BadRequestException('Unknown village');
    const exists = await this.prisma.user.findFirst({ where: email ? { email } : { phone }, select: { id: true } });
    if (exists) throw new ConflictException('This email or phone already has an account');
    const passwordHash = await argon2.hash(dto.password);
    const result = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({ data: { email, phone, passwordHash, displayName: dto.ownerName.trim(), status: 'ACTIVE' } });
      const org = await tx.organization.create({ data: { name: dto.clinicName.trim(), type: dto.type, verificationStatus: 'PENDING' } });
      await tx.branch.create({ data: { organizationId: org.id, villageId: dto.villageId, name: dto.clinicName.trim(), addressLine: dto.addressLine.trim(), phone: dto.phone } });
      await tx.organizationMembership.create({ data: { userId: user.id, organizationId: org.id, role: MembershipRole.OWNER, status: MembershipStatus.ACTIVE } });
      await tx.auditLog.create({ data: { actorUserId: user.id, actorType: AuditActorType.USER, action: 'CLINIC_SELF_SIGNUP', entityType: 'Organization', entityId: org.id, reason: dto.note?.trim() || null } });
      return { organizationId: org.id };
    });
    return { ok: true, ...result, status: 'PENDING_REVIEW' };
  }
}
