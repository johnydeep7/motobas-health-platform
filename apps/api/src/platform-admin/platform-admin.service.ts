import { HttpException, HttpStatus, Injectable, UnauthorizedException, BadRequestException, NotFoundException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import * as argon2 from 'argon2';
import { AuditActorType, VerificationStatus } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PaymentsService } from '../payments/payments.service';
import { Prisma } from '../generated/prisma/client';
import { sqlTable } from '../common/db-schema';
import { loadSecurityThresholds, recordSecurityEvent, SECURITY_EVENT_KINDS, type SecurityEventKind } from '../common/security-events';
import { generateRecoveryCodes, generateSecret, normalizeRecoveryCode, otpauthUri, TOTP_DIGITS, verifyTotp } from '../common/totp';
import { settleDirectoryClaim } from './directory-claim-outcome';

const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const codeDigest = (code: string) => createHash('sha256').update(normalizeRecoveryCode(code)).digest('hex');
/**
 * A code from the authenticator app is six digits and nothing else. Anything carrying a letter is a recovery code,
 * even when its digits happen to add up to six: recovery codes are base32, so one in every few hundred carries
 * exactly six digit characters and used to be read as an app code and refused.
 */
const looksLikeTotpCode = (code: string) => {
  const raw = String(code ?? '').trim();
  return !/[A-Za-z]/.test(raw) && raw.replace(/\D/g, '').length === TOTP_DIGITS;
};
const SESSION_HOURS = 4;
const MAX_FAILED_LOGINS = 10;
const LOCKOUT_MS = 15 * 60_000;
/** How long the password step stays valid while the administrator fetches a code, and how many tries it allows. */
const CHALLENGE_MINUTES = 10;
const MAX_CHALLENGE_ATTEMPTS = 5;

// Real argon2 hash of a random string, only used to burn the same CPU time as a real check.
const DUMMY_HASH = argon2.hash(randomBytes(16).toString('hex'));

@Injectable()
export class PlatformAdminService {
  constructor(private readonly prisma: PrismaService, private readonly payments: PaymentsService) {}

  /**
   * Per-account brute-force guard. The IP limit in main.ts can be reset by a caller that changes its address, and the
   * administrator account is the one password that opens every clinic's data, so the account counts its own failures
   * the same way a clinic login does.
   */
  private readonly failedLogins = new Map<string, { count: number; resetAt: number }>();

  private assertNotLocked(key: string, ip?: string) {
    const e = this.failedLogins.get(key);
    if (e && e.resetAt <= Date.now()) this.failedLogins.delete(key);
    else if (e && e.count >= MAX_FAILED_LOGINS) {
      recordSecurityEvent('LOGIN_LOCKED', '/api/v1/platform-admin/login', ip);
      throw new HttpException('Too many failed attempts; retry later', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private noteFailure(key: string) {
    if (this.failedLogins.size > 1000) this.failedLogins.clear();
    const e = this.failedLogins.get(key);
    if (!e || e.resetAt <= Date.now()) this.failedLogins.set(key, { count: 1, resetAt: Date.now() + LOCKOUT_MS });
    else e.count += 1;
  }

  /**
   * Step one of the sign-in.
   *
   * Without a second factor this is the whole login, exactly as before. Once the administrator has enrolled an
   * authenticator app, the password alone only buys a ten-minute challenge: the session is issued when the code
   * arrives. Nothing here can lock the account out, because an account with no confirmed enrolment never asks for a
   * code at all.
   */
  async login(email: string, password: string, ip?: string) {
    const lockKey = email.trim().toLowerCase();
    this.assertNotLocked(lockKey, ip);
    const admin = await this.prisma.platformAdmin.findUnique({ where: { email: lockKey } });
    const verified = admin && admin.status === 'ACTIVE' ? await argon2.verify(admin.passwordHash, password).catch(() => false) : false;
    if (!verified || !admin) {
      // Burn the same CPU time when no administrator has that address, so the reply does not say which addresses exist.
      if (!admin) await argon2.verify(await DUMMY_HASH, password).catch(() => false);
      this.noteFailure(lockKey);
      recordSecurityEvent('ADMIN_LOGIN_FAILED', '/api/v1/platform-admin/login', ip);
      throw new UnauthorizedException('Invalid administrator credentials');
    }
    this.failedLogins.delete(lockKey);
    if (admin.totpEnabledAt) {
      const challenge = randomBytes(32).toString('base64url');
      const expiresAt = new Date(Date.now() + CHALLENGE_MINUTES * 60_000);
      await this.prisma.platformAdminLoginChallenge.create({ data: { adminId: admin.id, tokenHash: digest(challenge), expiresAt } });
      return { totpRequired: true as const, challenge, expiresAt };
    }
    return { totpRequired: false as const, ...(await this.issueSession(admin)) };
  }

  private async issueSession(admin: { id: string; email: string; displayName: string }) {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000);
    await this.prisma.platformAdminSession.create({ data: { adminId: admin.id, tokenHash: digest(token), expiresAt } });
    return { token, expiresAt, admin: { id: admin.id, email: admin.email, displayName: admin.displayName } };
  }

  /**
   * Step two: the code from the authenticator app, or one of the recovery codes.
   *
   * The attempt counter lives on the challenge, so a wrong code burns one of five tries rather than being free. A
   * code is accepted once: the counter it matched is remembered on the administrator row and only later counters
   * count, so a code seen over someone's shoulder is worthless the moment it has been used.
   */
  async completeTotpLogin(challengeToken: string, code: string, ip?: string) {
    const challenge = typeof challengeToken === 'string' && challengeToken.length >= 32
      ? await this.prisma.platformAdminLoginChallenge.findUnique({ where: { tokenHash: digest(challengeToken) }, include: { admin: true } })
      : null;
    if (!challenge || challenge.expiresAt <= new Date() || challenge.admin.status !== 'ACTIVE') {
      recordSecurityEvent('ADMIN_TOTP_FAILED', '/api/v1/platform-admin/login/totp', ip);
      throw new UnauthorizedException('Sign-in challenge expired; sign in again');
    }
    if (challenge.attempts >= MAX_CHALLENGE_ATTEMPTS) {
      await this.prisma.platformAdminLoginChallenge.delete({ where: { id: challenge.id } }).catch(() => undefined);
      recordSecurityEvent('ADMIN_TOTP_FAILED', '/api/v1/platform-admin/login/totp', ip);
      throw new UnauthorizedException('Too many wrong codes; sign in again');
    }
    await this.prisma.platformAdminLoginChallenge.update({ where: { id: challenge.id }, data: { attempts: { increment: 1 } } });

    const admin = challenge.admin;
    const digits = String(code ?? '').replace(/\D/g, '');
    let accepted = false;
    if (admin.totpSecret && looksLikeTotpCode(code)) {
      const result = verifyTotp(admin.totpSecret, digits, { lastCounter: Number(admin.totpLastCounter ?? 0) });
      if (result.ok && result.counter) {
        await this.prisma.platformAdmin.update({ where: { id: admin.id }, data: { totpLastCounter: BigInt(result.counter) } });
        accepted = true;
      }
    } else {
      accepted = await this.consumeRecoveryCode(admin.id, code);
    }
    if (!accepted) {
      recordSecurityEvent('ADMIN_TOTP_FAILED', '/api/v1/platform-admin/login/totp', ip);
      throw new UnauthorizedException('That code is not right');
    }
    await this.prisma.platformAdminLoginChallenge.delete({ where: { id: challenge.id } }).catch(() => undefined);
    this.failedLogins.delete(admin.email);
    return this.issueSession(admin);
  }

  private async consumeRecoveryCode(adminId: string, code: string): Promise<boolean> {
    if (normalizeRecoveryCode(code).length !== 11) return false;
    const row = await this.prisma.platformAdminRecoveryCode.findFirst({ where: { adminId, codeHash: codeDigest(code), usedAt: null }, select: { id: true } });
    if (!row) return false;
    // Claim it atomically: two requests presenting the same code must not both get a session.
    const claimed = await this.prisma.platformAdminRecoveryCode.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } });
    if (claimed.count !== 1) return false;
    await this.prisma.auditLog.create({ data: {
      actorType: AuditActorType.ADMIN, action: 'ADMIN_RECOVERY_CODE_USED', entityType: 'PlatformAdmin', entityId: adminId,
      reason: 'Sign-in with a recovery code', metadata: { platformAdminId: adminId },
    } }).catch(() => undefined);
    return true;
  }

  // ---------- Enrolment, recovery codes and the security panel ----------

  async totpState(adminId: string) {
    const [admin, recoveryCodesLeft] = await Promise.all([
      this.prisma.platformAdmin.findUnique({ where: { id: adminId }, select: { totpEnabledAt: true, totpSecret: true } }),
      this.prisma.platformAdminRecoveryCode.count({ where: { adminId, usedAt: null } }),
    ]);
    return {
      enabled: Boolean(admin?.totpEnabledAt),
      enabledAt: admin?.totpEnabledAt ?? null,
      /** An enrolment was started and the code has not been confirmed yet: nothing is enforced in that state. */
      pending: Boolean(admin?.totpSecret && !admin?.totpEnabledAt),
      recoveryCodesLeft,
    };
  }

  /** Starts an enrolment. Returns the secret once, as a QR payload and as text for people who type it by hand. */
  async startTotpEnrolment(adminId: string) {
    const admin = await this.prisma.platformAdmin.findUnique({ where: { id: adminId }, select: { email: true, totpEnabledAt: true } });
    if (!admin) throw new NotFoundException('Administrator not found');
    if (admin.totpEnabledAt) throw new BadRequestException('Two-step verification is already on');
    const secret = generateSecret();
    await this.prisma.platformAdmin.update({ where: { id: adminId }, data: { totpSecret: secret } });
    await this.prisma.auditLog.create({ data: {
      actorType: AuditActorType.ADMIN, action: 'ADMIN_TOTP_ENROLMENT_STARTED', entityType: 'PlatformAdmin', entityId: adminId,
      metadata: { platformAdminId: adminId },
    } }).catch(() => undefined);
    return { secret, otpauthUri: otpauthUri(secret, admin.email), manualEntry: secret.match(/.{1,4}/g)?.join(' ') ?? secret };
  }

  /** Turns the factor on, and hands out the recovery codes. They are shown once and stored hashed. */
  async confirmTotpEnrolment(adminId: string, code: string) {
    const admin = await this.prisma.platformAdmin.findUnique({ where: { id: adminId }, select: { totpSecret: true, totpEnabledAt: true } });
    if (!admin) throw new NotFoundException('Administrator not found');
    if (admin.totpEnabledAt) throw new BadRequestException('Two-step verification is already on');
    if (!admin.totpSecret) throw new BadRequestException('Start the enrolment first');
    const result = verifyTotp(admin.totpSecret, code);
    if (!result.ok || !result.counter) {
      recordSecurityEvent('ADMIN_TOTP_FAILED', '/api/v1/platform-admin/security/totp/confirm');
      throw new UnauthorizedException('That code is not right; check the phone clock and try the current code');
    }
    const codes = generateRecoveryCodes();
    await this.prisma.$transaction([
      this.prisma.platformAdminRecoveryCode.deleteMany({ where: { adminId } }),
      this.prisma.platformAdminRecoveryCode.createMany({ data: codes.map((c) => ({ adminId, codeHash: codeDigest(c) })) }),
      this.prisma.platformAdmin.update({ where: { id: adminId }, data: { totpEnabledAt: new Date(), totpLastCounter: BigInt(result.counter) } }),
      this.prisma.auditLog.create({ data: {
        actorType: AuditActorType.ADMIN, action: 'ADMIN_TOTP_ENABLED', entityType: 'PlatformAdmin', entityId: adminId,
        metadata: { platformAdminId: adminId },
      } }),
    ]);
    return { enabled: true, recoveryCodes: codes };
  }

  /** Turns it off again. Requires a working code, so a stolen session alone cannot remove the factor. */
  async disableTotp(adminId: string, code: string) {
    const admin = await this.prisma.platformAdmin.findUnique({ where: { id: adminId }, select: { totpSecret: true, totpEnabledAt: true, totpLastCounter: true } });
    if (!admin?.totpEnabledAt) throw new BadRequestException('Two-step verification is not on');
    const digits = String(code ?? '').replace(/\D/g, '');
    let accepted = false;
    if (admin.totpSecret && looksLikeTotpCode(code)) {
      accepted = verifyTotp(admin.totpSecret, digits, { lastCounter: Number(admin.totpLastCounter ?? 0) }).ok;
    } else {
      accepted = await this.consumeRecoveryCode(adminId, code);
    }
    if (!accepted) {
      recordSecurityEvent('ADMIN_TOTP_FAILED', '/api/v1/platform-admin/security/totp/disable');
      throw new UnauthorizedException('That code is not right');
    }
    await this.prisma.$transaction([
      this.prisma.platformAdminRecoveryCode.deleteMany({ where: { adminId } }),
      this.prisma.platformAdminLoginChallenge.deleteMany({ where: { adminId } }),
      this.prisma.platformAdmin.update({ where: { id: adminId }, data: { totpSecret: null, totpEnabledAt: null, totpLastCounter: null } }),
      this.prisma.auditLog.create({ data: {
        actorType: AuditActorType.ADMIN, action: 'ADMIN_TOTP_DISABLED', entityType: 'PlatformAdmin', entityId: adminId,
        metadata: { platformAdminId: adminId },
      } }),
    ]);
    return { enabled: false };
  }

  /** New recovery codes, for when the printed list is lost. The old ones stop working immediately. */
  async regenerateRecoveryCodes(adminId: string, code: string) {
    const admin = await this.prisma.platformAdmin.findUnique({ where: { id: adminId }, select: { totpSecret: true, totpEnabledAt: true, totpLastCounter: true } });
    if (!admin?.totpEnabledAt || !admin.totpSecret) throw new BadRequestException('Two-step verification is not on');
    const digits = String(code ?? '').replace(/\D/g, '');
    const result = digits.length === TOTP_DIGITS ? verifyTotp(admin.totpSecret, digits, { lastCounter: Number(admin.totpLastCounter ?? 0) }) : { ok: false as const };
    // A recovery code proves the same thing as a code from the app, so either one may reissue the list.
    const accepted = result.ok ? result : { ok: await this.consumeRecoveryCode(adminId, code), counter: undefined };
    if (!accepted.ok) {
      recordSecurityEvent('ADMIN_TOTP_FAILED', '/api/v1/platform-admin/security/recovery-codes');
      throw new UnauthorizedException('That code is not right');
    }
    const codes = generateRecoveryCodes();
    await this.prisma.$transaction([
      this.prisma.platformAdminRecoveryCode.deleteMany({ where: { adminId } }),
      this.prisma.platformAdminRecoveryCode.createMany({ data: codes.map((c) => ({ adminId, codeHash: codeDigest(c) })) }),
      ...(accepted.counter ? [this.prisma.platformAdmin.update({ where: { id: adminId }, data: { totpLastCounter: BigInt(accepted.counter) } })] : []),
      this.prisma.auditLog.create({ data: {
        actorType: AuditActorType.ADMIN, action: 'ADMIN_RECOVERY_CODES_REGENERATED', entityType: 'PlatformAdmin', entityId: adminId,
        metadata: { platformAdminId: adminId },
      } }),
    ]);
    return { recoveryCodes: codes };
  }

  /**
   * What the security log says right now, with the same thresholds the GitHub Actions watch uses, so the panel and
   * the email can never disagree about whether something is a spike.
   */
  async securityStatus(adminId: string) {
    const thresholds = loadSecurityThresholds();
    const windowStart = new Date(Date.now() - thresholds.windowMinutes * 60_000);
    const dayStart = new Date(Date.now() - 86_400_000);
    const [windowRows, dayRows, topRoutes, totp] = await Promise.all([
      this.prisma.securityEvent.groupBy({ by: ['kind'], where: { bucketStart: { gte: windowStart } }, _sum: { count: true } }),
      this.prisma.securityEvent.groupBy({ by: ['kind'], where: { bucketStart: { gte: dayStart } }, _sum: { count: true } }),
      this.prisma.securityEvent.groupBy({ by: ['route'], where: { bucketStart: { gte: dayStart } }, _sum: { count: true }, orderBy: { _sum: { count: 'desc' } }, take: 5 }),
      this.totpState(adminId),
    ]);
    const sum = (rows: Array<{ kind: string; _sum: { count: number | null } }>) => Object.fromEntries(rows.map((r) => [r.kind, Number(r._sum.count ?? 0)]));
    const counts = sum(windowRows) as Partial<Record<SecurityEventKind, number>>;
    const last24h = sum(dayRows) as Partial<Record<SecurityEventKind, number>>;

    const titles: Record<SecurityEventKind, { title: string; detail: (n: number, limit: number, windowMinutes: number) => string }> = {
      LOGIN_FAILED: {
        title: 'محاولات دخول فاشلة كتير',
        detail: (n, limit, w) => `${n} محاولة دخول فاشلة في آخر ${w} دقيقة (الحد ${limit}). يمكن حد بيجرب باسوردات على حسابات العيادات.`,
      },
      ADMIN_LOGIN_FAILED: {
        title: 'محاولات دخول على حساب الإدارة',
        detail: (n, limit, w) => `${n} محاولة فاشلة على دخول الإدارة في آخر ${w} دقيقة (الحد ${limit}). الحساب ده بيفتح بيانات كل العيادات.`,
      },
      LOGIN_LOCKED: {
        title: 'حسابات اتقفلت بعد محاولات فاشلة',
        detail: (n, limit, w) => `${n} مرة اتقفل فيها حساب مؤقتاً بعد 10 محاولات فاشلة في آخر ${w} دقيقة (الحد ${limit}).`,
      },
      ADMIN_TOTP_FAILED: {
        title: 'أكواد تحقق بخطوتين غلط',
        detail: (n, limit, w) => `${n} كود تحقق غلط على حساب الإدارة في آخر ${w} دقيقة (الحد ${limit}).`,
      },
      RATE_LIMITED: {
        title: 'طلبات مرفوضة كتير',
        detail: (n, limit, w) => `${n} طلب اترفض بحد السرعة في آخر ${w} دقيقة (الحد ${limit}). يمكن فيه محاولة إغراق أو سكربت بيلف على الموقع.`,
      },
    };

    const tripped = SECURITY_EVENT_KINDS.flatMap((kind) => {
      const limit = thresholds.alertOn[kind];
      const n = counts[kind] ?? 0;
      if (!limit || n < limit) return [];
      const copy = titles[kind];
      return [{ code: kind, severity: kind === 'ADMIN_LOGIN_FAILED' || kind === 'ADMIN_TOTP_FAILED' ? 'ERROR' : 'WARNING', title: copy.title, detail: copy.detail(n, limit, thresholds.windowMinutes) }];
    });

    return {
      generatedAt: new Date().toISOString(),
      windowMinutes: thresholds.windowMinutes,
      thresholds: thresholds.alertOn,
      counts,
      last24h,
      topRoutes: topRoutes.map((r) => ({ route: r.route, count: Number(r._sum.count ?? 0) })),
      tripped,
      totp,
    };
  }

  async logout(token?: string) {
    if (token) await this.prisma.platformAdminSession.updateMany({
      where: { tokenHash: digest(token), revokedAt: null }, data: { revokedAt: new Date() },
    });
  }

  async dashboard() {
    const [organizationsPending, organizationsVerified, doctorsPending, branchesInactive, servicesInactive] = await Promise.all([
      this.prisma.organization.count({ where: { verificationStatus: { in: ['UNVERIFIED', 'PENDING'] } } }),
      this.prisma.organization.count({ where: { verificationStatus: 'VERIFIED' } }),
      this.prisma.doctorProfile.count({ where: { verification: { in: ['UNVERIFIED', 'PENDING'] } } }),
      this.prisma.branch.count({ where: { isActive: false } }),
      this.prisma.branchService.count({ where: { isActive: false } }),
    ]);
    return { organizationsPending, organizationsVerified, doctorsPending, branchesInactive, servicesInactive };
  }


  /** Key numbers for the owner of the platform. Counts only: no patient names, phones or booking details. */
  async overview(days = 30) {
    const d = Math.min(Math.max(Math.floor(days) || 30, 1), 90);
    // One definition of "a booking" for every number below, the same one the analytics report uses: the appointment
    // date in Cairo (the confirmed time, or the time the patient asked for when it is still a request). The window is
    // the last d days up to the end of today; appointments after today are counted apart as "upcoming" (active bookings only, like the analytics report), so a booking
    // made today for next week is neither lost nor mixed into past days.
    const cairoDay = (t: number) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
    const todayKey = cairoDay(Date.now());
    const fromKey = cairoDay(Date.now() - (d - 1) * 86400_000);
    const start = new Date(`${fromKey}T00:00:00+02:00`);
    const todayStart = new Date(`${todayKey}T00:00:00+02:00`);
    const tomorrowStart = new Date(todayStart.getTime() + 86400_000);
    const since = new Date(Date.now() - d * 86400_000);
    const appt = (gte: Date, lt?: Date) => ({ OR: [
      { confirmedStartAt: { gte, ...(lt ? { lt } : {}) } },
      { confirmedStartAt: null, preferredStartAt: { gte, ...(lt ? { lt } : {}) } },
    ] });
    const inWindow = appt(start, tomorrowStart);
    const [orgByStatus, bookingByStatus, bySource, todayCount, upcoming, madeInWindow, newOrgs, users, listings, activeBranches, topServices] = await Promise.all([
      this.prisma.organization.groupBy({ by: ['verificationStatus'], _count: { _all: true } }),
      this.prisma.booking.groupBy({ by: ['status'], where: inWindow, _count: { _all: true } }),
      this.prisma.booking.groupBy({ by: ['source'], where: inWindow, _count: { _all: true } }),
      this.prisma.booking.count({ where: appt(todayStart, tomorrowStart) }),
      this.prisma.booking.count({ where: { AND: [appt(tomorrowStart), { status: { in: ['PENDING', 'CONFIRMED', 'CHECKED_IN', 'COMPLETED'] } }] } }),
      this.prisma.booking.count({ where: { createdAt: { gte: since } } }),
      this.prisma.organization.count({ where: { createdAt: { gte: since } } }),
      this.prisma.user.count({ where: { createdAt: { gte: since } } }),
      this.prisma.directoryListing.count(),
      this.prisma.branch.count({ where: { isActive: true } }),
      this.prisma.booking.groupBy({ by: ['branchServiceId'], where: inWindow, _count: { _all: true }, orderBy: { _count: { branchServiceId: 'desc' } }, take: 5 }),
    ]);
    const perDayRows = await this.prisma.$queryRaw<Array<{ day: string; n: number }>>`SELECT to_char(COALESCE(confirmed_start_at, preferred_start_at) AT TIME ZONE 'Africa/Cairo', 'YYYY-MM-DD') AS day, count(*)::int AS n FROM ${Prisma.raw(sqlTable('bookings'))} WHERE COALESCE(confirmed_start_at, preferred_start_at) >= ${start} AND COALESCE(confirmed_start_at, preferred_start_at) < ${tomorrowStart} GROUP BY 1`;
    const perDay = new Map(perDayRows.map((r) => [r.day, Number(r.n)]));
    const daily = Array.from({ length: d }, (_, i) => { const date = cairoDay(Date.now() - (d - 1 - i) * 86400_000); return { date, bookings: perDay.get(date) ?? 0 }; });
    const names = await this.prisma.branchService.findMany({ where: { id: { in: topServices.map((t) => t.branchServiceId) } }, select: { id: true, medicalService: { select: { nameAr: true } } } });
    const nm = new Map(names.map((n) => [n.id, n.medicalService.nameAr]));
    const st = Object.fromEntries(bookingByStatus.map((b) => [b.status, b._count._all])) as Record<string, number>;
    const total = Object.values(st).reduce((a, b) => a + b, 0);
    const closed = (st.COMPLETED ?? 0) + (st.NO_SHOW ?? 0);
    return {
      days: d, daily,
      window: { from: fromKey, to: todayKey, basis: 'APPOINTMENT_DATE', timeZone: 'Africa/Cairo' },
      clinicsByStatus: Object.fromEntries(orgByStatus.map((o) => [o.verificationStatus, o._count._all])),
      activeBranches, directoryListings: listings, newClinics: newOrgs, newAccounts: users,
      bookings: { total, today: todayCount, upcoming, madeInWindow, byStatus: st, bySource: Object.fromEntries(bySource.map((b) => [b.source, b._count._all])) },
      rates: { noShowPct: closed ? Math.round(((st.NO_SHOW ?? 0) / closed) * 100) : null, cancelPct: total ? Math.round(((st.CANCELLED ?? 0) / total) * 100) : null },
      topServices: topServices.map((t) => ({ name: nm.get(t.branchServiceId) ?? '', bookings: t._count._all })),
    };
  }

  /** Recent audit entries. Metadata is not returned (it may hold contact details); action, entity and reason are enough to review. */
  async auditLog(limit = 50) {
    const rows = await this.prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: Math.min(Math.max(Math.floor(limit) || 50, 1), 200),
      select: { id: true, action: true, actorType: true, entityType: true, entityId: true, reason: true, createdAt: true } });
    return { entries: rows };
  }

  async reviewQueues() {
    const [organizations, doctors] = await Promise.all([
      this.prisma.organization.findMany({
        where: { verificationStatus: { in: ['UNVERIFIED', 'PENDING'] } },
        orderBy: { createdAt: 'asc' }, take: 100,
        select: { id: true, name: true, type: true, verificationStatus: true, createdAt: true,
          branches: { select: { id: true, name: true, addressLine: true, village: { select: { nameAr: true } } } } },
      }),
      this.prisma.doctorProfile.findMany({
        where: { verification: { in: ['UNVERIFIED', 'PENDING'] } },
        orderBy: { fullName: 'asc' }, take: 100,
        select: { id: true, fullName: true, professionalBio: true, credentialRef: true, verification: true,
          specialties: { select: { specialty: { select: { nameAr: true } } } },
          organizationLinks: { where: { isActive: true }, select: { branch: { select: { id: true, name: true, organization: { select: { id: true, name: true, verificationStatus: true } } } } } } },
      }),
    ]);
    return { organizations, doctors };
  }

  /** Branches with their services so an admin can activate or deactivate them. Inactive first. */
  async branchCatalog(filter: 'all' | 'inactive') {
    const where = filter === 'inactive' ? { OR: [{ isActive: false }, { services: { some: { isActive: false } } }] } : {};
    const branches = await this.prisma.branch.findMany({
      where, orderBy: [{ isActive: 'asc' }, { name: 'asc' }], take: 100,
      select: { id: true, name: true, addressLine: true, isActive: true, village: { select: { nameAr: true } },
        organization: { select: { id: true, name: true, verificationStatus: true } },
        services: { orderBy: { isActive: 'asc' }, select: { id: true, isActive: true, bookingMode: true, medicalService: { select: { nameAr: true } }, doctor: { select: { fullName: true, verification: true } } } } },
    });
    return { branches: branches.map((b) => ({
      ...b,
      canActivate: b.organization.verificationStatus === 'VERIFIED',
      services: b.services.map((sv) => ({ ...sv, canActivate: b.isActive && b.organization.verificationStatus === 'VERIFIED' && (!sv.doctor || sv.doctor.verification === 'VERIFIED') })),
    })) };
  }

  async reviewOrganization(adminId: string, organizationId: string, decision: 'VERIFIED' | 'REJECTED', reason: string) {
    const current = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true, verificationStatus: true } });
    if (!current) throw new NotFoundException('Organization not found');
    if (!['UNVERIFIED', 'PENDING', 'REJECTED'].includes(current.verificationStatus)) {
      throw new BadRequestException('Organization is not in a reviewable state');
    }
    return this.prisma.$transaction(async tx => {
      const updated = await tx.organization.update({ where: { id: organizationId }, data: {
        verificationStatus: decision as VerificationStatus,
        verifiedAt: decision === 'VERIFIED' ? new Date() : null,
        lastReviewedAt: new Date(),
      } });
      await tx.auditLog.create({ data: {
        actorType: AuditActorType.ADMIN, action: `ORGANIZATION_${decision}`,
        entityType: 'Organization', entityId: organizationId, reason,
        metadata: { platformAdminId: adminId, previousStatus: current.verificationStatus, newStatus: decision },
      } });
      // Approving an organisation that claimed a directory place is what puts that place on its page.
      await settleDirectoryClaim(tx, organizationId, decision, { type: 'ADMIN', id: adminId, reason });
      return updated;
    });
  }

  /** Verified clinics with where their online payments go. Only an admin can set PLATFORM. No keys are returned. */
  async paymentDestinations() {
    const orgs = await this.prisma.organization.findMany({
      where: { verificationStatus: 'VERIFIED' }, orderBy: { name: 'asc' }, take: 200,
      select: { id: true, name: true, paymentDestination: true, paymentAccount: { select: { id: true } } },
    });
    return {
      platformAccountAvailable: this.payments.platformDestinationAvailable(),
      organizations: orgs.map((o) => ({ id: o.id, name: o.name, destination: o.paymentDestination, hasOwnAccount: !!o.paymentAccount })),
    };
  }

  setPaymentDestination(adminId: string, organizationId: string, destination: 'CLINIC' | 'PLATFORM') {
    return this.payments.setDestination(organizationId, destination, { type: 'ADMIN', id: adminId });
  }

  async directoryListings(status?: string) {
    const where = status && ['UNVERIFIED', 'VERIFIED', 'REJECTED'].includes(status) ? { verificationStatus: status as VerificationStatus } : {};
    const [items, groups] = await Promise.all([
      this.prisma.directoryListing.findMany({ where, orderBy: [{ specialtyAr: 'asc' }, { nameAr: 'asc' }] }),
      this.prisma.directoryListing.groupBy({ by: ['specialtyAr', 'verificationStatus'], _count: { _all: true } }),
    ]);
    const counts: Record<string, Record<string, number>> = {};
    for (const g of groups) (counts[g.specialtyAr] ??= {})[g.verificationStatus] = g._count._all;
    return { items, countsBySpecialty: counts };
  }

  async reviewDirectoryListing(adminId: string, id: string, decision: 'VERIFIED' | 'UNVERIFIED' | 'REJECTED', reason: string) {
    const current = await this.prisma.directoryListing.findUnique({ where: { id }, select: { id: true, verificationStatus: true } });
    if (!current) throw new NotFoundException('Listing not found');
    return this.prisma.$transaction(async tx => {
      // Only a verification carries who verified it and when; sending a place back to unverified clears both.
      const verified = decision === 'VERIFIED';
      const updated = await tx.directoryListing.update({ where: { id }, data: {
        verificationStatus: decision as VerificationStatus,
        verifiedAt: verified ? new Date() : null,
        verifiedBy: verified ? adminId : null,
      } });
      await tx.auditLog.create({ data: {
        actorType: AuditActorType.ADMIN, action: `DIRECTORY_LISTING_${decision}`,
        entityType: 'DirectoryListing', entityId: id, reason,
        metadata: { platformAdminId: adminId, previousStatus: current.verificationStatus, newStatus: decision },
      } });
      return updated;
    });
  }

  async reviewDoctor(adminId: string, doctorId: string, decision: 'VERIFIED' | 'REJECTED', reason: string) {
    const current = await this.prisma.doctorProfile.findUnique({ where: { id: doctorId }, select: { id: true, verification: true } });
    if (!current) throw new NotFoundException('Doctor profile not found');
    if (!['UNVERIFIED', 'PENDING', 'REJECTED'].includes(current.verification)) {
      throw new BadRequestException('Doctor profile is not in a reviewable state');
    }
    return this.prisma.$transaction(async tx => {
      const updated = await tx.doctorProfile.update({ where: { id: doctorId }, data: { verification: decision as VerificationStatus } });
      await tx.auditLog.create({ data: {
        actorType: AuditActorType.ADMIN, action: `DOCTOR_${decision}`,
        entityType: 'DoctorProfile', entityId: doctorId, reason,
        metadata: { platformAdminId: adminId, previousStatus: current.verification, newStatus: decision },
      } });
      return updated;
    });
  }

  async setBranchActive(adminId: string, organizationId: string, branchId: string, active: boolean, reason: string) {
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, organizationId, ...(active ? { organization: { verificationStatus: 'VERIFIED' } } : {}) },
      select: { id: true, isActive: true },
    });
    if (!branch) throw new BadRequestException('Branch not found or organization is not verified');
    return this.prisma.$transaction(async tx => {
      const updated = await tx.branch.update({ where: { id: branchId }, data: { isActive: active } });
      if (!active) await tx.branchService.updateMany({ where: { branchId }, data: { isActive: false } });
      await tx.auditLog.create({ data: {
        actorType: AuditActorType.ADMIN, action: active ? 'BRANCH_ACTIVATED' : 'BRANCH_DEACTIVATED',
        entityType: 'Branch', entityId: branchId, reason, metadata: { platformAdminId: adminId },
      } });
      return updated;
    });
  }

  async setServiceActive(adminId: string, organizationId: string, branchId: string, serviceId: string, active: boolean, reason: string) {
    const offering = await this.prisma.branchService.findFirst({
      where: { id: serviceId, branchId, branch: { organizationId, isActive: true, organization: { verificationStatus: 'VERIFIED' } },
        ...(active ? { OR: [{ doctorId: null }, { doctor: { verification: 'VERIFIED' } }] } : {}) },
      select: { id: true },
    });
    if (!offering) throw new BadRequestException('Service cannot be activated until its branch, organization, and linked doctor are verified');
    return this.prisma.$transaction(async tx => {
      const updated = await tx.branchService.update({ where: { id: serviceId }, data: { isActive: active } });
      await tx.auditLog.create({ data: {
        actorType: AuditActorType.ADMIN, action: active ? 'BRANCH_SERVICE_ACTIVATED' : 'BRANCH_SERVICE_DEACTIVATED',
        entityType: 'BranchService', entityId: serviceId, reason, metadata: { platformAdminId: adminId },
      } });
      return updated;
    });
  }
}
