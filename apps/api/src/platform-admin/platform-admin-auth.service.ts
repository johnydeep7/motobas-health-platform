import { HttpException, HttpStatus, Injectable, UnauthorizedException, BadRequestException, NotFoundException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import * as argon2 from 'argon2';
import { AuditActorType } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PlatformRulesService } from '../platform-rules/platform-rules.service';
import { loadSecurityThresholds, recordSecurityEvent, SECURITY_EVENT_KINDS, type SecurityEventKind } from '../common/security-events';
import { generateRecoveryCodes, generateSecret, normalizeRecoveryCode, otpauthUri, TOTP_DIGITS, verifyTotp } from '../common/totp';
import { RETENTION_DELETED_ACTION, RETENTION_NOTICE_ACTION, RETENTION_NOTICE_DAYS } from '../retention/retention.jobs';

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

/**
 * Who the platform owner is: signing in, the second factor, and the sessions that follow.
 *
 * Split out of one 553-line service that also held every review queue and the reporting behind them. The two
 * halves answer different questions and change for different reasons; this one is the only place a password,
 * a TOTP secret or a session token is read.
 */
@Injectable()
export class PlatformAdminAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rules: PlatformRulesService,
  ) {}

  private readonly failedLogins = new Map<string, { count: number; resetAt: number }>();

  private assertNotLocked(key: string, ip?: string, maxFailed: number = MAX_FAILED_LOGINS) {
    const e = this.failedLogins.get(key);
    if (e && e.resetAt <= Date.now()) this.failedLogins.delete(key);
    else if (e && e.count >= maxFailed) {
      recordSecurityEvent('LOGIN_LOCKED', '/api/v1/platform-admin/login', ip);
      throw new HttpException(
        { code: 'ADMIN_TOO_MANY_FAILED_ATTEMPTS_RETRY_LATER', message: 'Too many failed attempts; retry later' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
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
    // «قواعد المنصة»: how many wrong passwords lock the panel is his number. A read that fails falls back to the
    // shipped one rather than letting the lockout disappear.
    const maxFailed = await this.rules
      .get()
      .then((rules) => rules.maxFailedLogins)
      .catch(() => MAX_FAILED_LOGINS);
    this.assertNotLocked(lockKey, ip, maxFailed);
    const admin = await this.prisma.platformAdmin.findUnique({ where: { email: lockKey } });
    const verified = admin && admin.status === 'ACTIVE' ? await argon2.verify(admin.passwordHash, password).catch(() => false) : false;
    if (!verified || !admin) {
      // Burn the same CPU time when no administrator has that address, so the reply does not say which addresses exist.
      if (!admin) await argon2.verify(await DUMMY_HASH, password).catch(() => false);
      this.noteFailure(lockKey);
      recordSecurityEvent('ADMIN_LOGIN_FAILED', '/api/v1/platform-admin/login', ip);
      throw new UnauthorizedException({ code: 'ADMIN_INVALID_ADMINISTRATOR_CREDENTIALS', message: 'Invalid administrator credentials' });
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
    const challenge =
      typeof challengeToken === 'string' && challengeToken.length >= 32
        ? await this.prisma.platformAdminLoginChallenge.findUnique({
            where: { tokenHash: digest(challengeToken) },
            include: { admin: true },
          })
        : null;
    if (!challenge || challenge.expiresAt <= new Date() || challenge.admin.status !== 'ACTIVE') {
      recordSecurityEvent('ADMIN_TOTP_FAILED', '/api/v1/platform-admin/login/totp', ip);
      throw new UnauthorizedException({
        code: 'ADMIN_SIGN_IN_CHALLENGE_EXPIRED_SIGN_IN',
        message: 'Sign-in challenge expired; sign in again',
      });
    }
    if (challenge.attempts >= MAX_CHALLENGE_ATTEMPTS) {
      await this.prisma.platformAdminLoginChallenge.delete({ where: { id: challenge.id } }).catch(() => undefined);
      recordSecurityEvent('ADMIN_TOTP_FAILED', '/api/v1/platform-admin/login/totp', ip);
      throw new UnauthorizedException({ code: 'ADMIN_TOO_MANY_WRONG_CODES_SIGN_IN', message: 'Too many wrong codes; sign in again' });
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
      throw new UnauthorizedException({ code: 'ADMIN_THAT_CODE_IS_NOT_RIGHT', message: 'That code is not right' });
    }
    await this.prisma.platformAdminLoginChallenge.delete({ where: { id: challenge.id } }).catch(() => undefined);
    this.failedLogins.delete(admin.email);
    return this.issueSession(admin);
  }

  private async consumeRecoveryCode(adminId: string, code: string): Promise<boolean> {
    if (normalizeRecoveryCode(code).length !== 11) return false;
    const row = await this.prisma.platformAdminRecoveryCode.findFirst({
      where: { adminId, codeHash: codeDigest(code), usedAt: null },
      select: { id: true },
    });
    if (!row) return false;
    // Claim it atomically: two requests presenting the same code must not both get a session.
    const claimed = await this.prisma.platformAdminRecoveryCode.updateMany({
      where: { id: row.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (claimed.count !== 1) return false;
    await this.prisma.auditLog
      .create({
        data: {
          actorType: AuditActorType.ADMIN,
          action: 'ADMIN_RECOVERY_CODE_USED',
          entityType: 'PlatformAdmin',
          entityId: adminId,
          reason: 'Sign-in with a recovery code',
          metadata: { platformAdminId: adminId },
        },
      })
      .catch(() => undefined);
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
    if (!admin) throw new NotFoundException({ code: 'ADMIN_ADMINISTRATOR_NOT_FOUND', message: 'Administrator not found' });
    if (admin.totpEnabledAt)
      throw new BadRequestException({ code: 'ADMIN_TWO_STEP_VERIFICATION_IS_ALREADY_ON', message: 'Two-step verification is already on' });
    const secret = generateSecret();
    await this.prisma.platformAdmin.update({ where: { id: adminId }, data: { totpSecret: secret } });
    await this.prisma.auditLog
      .create({
        data: {
          actorType: AuditActorType.ADMIN,
          action: 'ADMIN_TOTP_ENROLMENT_STARTED',
          entityType: 'PlatformAdmin',
          entityId: adminId,
          metadata: { platformAdminId: adminId },
        },
      })
      .catch(() => undefined);
    return { secret, otpauthUri: otpauthUri(secret, admin.email), manualEntry: secret.match(/.{1,4}/g)?.join(' ') ?? secret };
  }

  /** Turns the factor on, and hands out the recovery codes. They are shown once and stored hashed. */
  async confirmTotpEnrolment(adminId: string, code: string) {
    const admin = await this.prisma.platformAdmin.findUnique({ where: { id: adminId }, select: { totpSecret: true, totpEnabledAt: true } });
    if (!admin) throw new NotFoundException({ code: 'ADMIN_ADMINISTRATOR_NOT_FOUND', message: 'Administrator not found' });
    if (admin.totpEnabledAt)
      throw new BadRequestException({ code: 'ADMIN_TWO_STEP_VERIFICATION_IS_ALREADY_ON', message: 'Two-step verification is already on' });
    if (!admin.totpSecret) throw new BadRequestException({ code: 'ADMIN_START_THE_ENROLMENT_FIRST', message: 'Start the enrolment first' });
    const result = verifyTotp(admin.totpSecret, code);
    if (!result.ok || !result.counter) {
      recordSecurityEvent('ADMIN_TOTP_FAILED', '/api/v1/platform-admin/security/totp/confirm');
      throw new UnauthorizedException({
        code: 'ADMIN_THAT_CODE_IS_NOT_RIGHT_CHECK',
        message: 'That code is not right; check the phone clock and try the current code',
      });
    }
    const codes = generateRecoveryCodes();
    await this.prisma.$transaction([
      this.prisma.platformAdminRecoveryCode.deleteMany({ where: { adminId } }),
      this.prisma.platformAdminRecoveryCode.createMany({ data: codes.map((c) => ({ adminId, codeHash: codeDigest(c) })) }),
      this.prisma.platformAdmin.update({
        where: { id: adminId },
        data: { totpEnabledAt: new Date(), totpLastCounter: BigInt(result.counter) },
      }),
      this.prisma.auditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          action: 'ADMIN_TOTP_ENABLED',
          entityType: 'PlatformAdmin',
          entityId: adminId,
          metadata: { platformAdminId: adminId },
        },
      }),
    ]);
    return { enabled: true, recoveryCodes: codes };
  }

  /** Turns it off again. Requires a working code, so a stolen session alone cannot remove the factor. */
  async disableTotp(adminId: string, code: string) {
    const admin = await this.prisma.platformAdmin.findUnique({
      where: { id: adminId },
      select: { totpSecret: true, totpEnabledAt: true, totpLastCounter: true },
    });
    if (!admin?.totpEnabledAt)
      throw new BadRequestException({ code: 'ADMIN_TWO_STEP_VERIFICATION_IS_NOT_ON', message: 'Two-step verification is not on' });
    const digits = String(code ?? '').replace(/\D/g, '');
    let accepted = false;
    if (admin.totpSecret && looksLikeTotpCode(code)) {
      accepted = verifyTotp(admin.totpSecret, digits, { lastCounter: Number(admin.totpLastCounter ?? 0) }).ok;
    } else {
      accepted = await this.consumeRecoveryCode(adminId, code);
    }
    if (!accepted) {
      recordSecurityEvent('ADMIN_TOTP_FAILED', '/api/v1/platform-admin/security/totp/disable');
      throw new UnauthorizedException({ code: 'ADMIN_THAT_CODE_IS_NOT_RIGHT', message: 'That code is not right' });
    }
    await this.prisma.$transaction([
      this.prisma.platformAdminRecoveryCode.deleteMany({ where: { adminId } }),
      this.prisma.platformAdminLoginChallenge.deleteMany({ where: { adminId } }),
      this.prisma.platformAdmin.update({ where: { id: adminId }, data: { totpSecret: null, totpEnabledAt: null, totpLastCounter: null } }),
      this.prisma.auditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          action: 'ADMIN_TOTP_DISABLED',
          entityType: 'PlatformAdmin',
          entityId: adminId,
          metadata: { platformAdminId: adminId },
        },
      }),
    ]);
    return { enabled: false };
  }

  /** New recovery codes, for when the printed list is lost. The old ones stop working immediately. */
  async regenerateRecoveryCodes(adminId: string, code: string) {
    const admin = await this.prisma.platformAdmin.findUnique({
      where: { id: adminId },
      select: { totpSecret: true, totpEnabledAt: true, totpLastCounter: true },
    });
    if (!admin?.totpEnabledAt || !admin.totpSecret)
      throw new BadRequestException({ code: 'ADMIN_TWO_STEP_VERIFICATION_IS_NOT_ON', message: 'Two-step verification is not on' });
    const digits = String(code ?? '').replace(/\D/g, '');
    const result =
      digits.length === TOTP_DIGITS
        ? verifyTotp(admin.totpSecret, digits, { lastCounter: Number(admin.totpLastCounter ?? 0) })
        : { ok: false as const };
    // A recovery code proves the same thing as a code from the app, so either one may reissue the list.
    const accepted = result.ok ? result : { ok: await this.consumeRecoveryCode(adminId, code), counter: undefined };
    if (!accepted.ok) {
      recordSecurityEvent('ADMIN_TOTP_FAILED', '/api/v1/platform-admin/security/recovery-codes');
      throw new UnauthorizedException({ code: 'ADMIN_THAT_CODE_IS_NOT_RIGHT', message: 'That code is not right' });
    }
    const codes = generateRecoveryCodes();
    await this.prisma.$transaction([
      this.prisma.platformAdminRecoveryCode.deleteMany({ where: { adminId } }),
      this.prisma.platformAdminRecoveryCode.createMany({ data: codes.map((c) => ({ adminId, codeHash: codeDigest(c) })) }),
      ...(accepted.counter
        ? [this.prisma.platformAdmin.update({ where: { id: adminId }, data: { totpLastCounter: BigInt(accepted.counter) } })]
        : []),
      this.prisma.auditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          action: 'ADMIN_RECOVERY_CODES_REGENERATED',
          entityType: 'PlatformAdmin',
          entityId: adminId,
          metadata: { platformAdminId: adminId },
        },
      }),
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
    const [windowRows, dayRows, topRoutes, totp, retention] = await Promise.all([
      this.prisma.securityEvent.groupBy({ by: ['kind'], where: { bucketStart: { gte: windowStart } }, _sum: { count: true } }),
      this.prisma.securityEvent.groupBy({ by: ['kind'], where: { bucketStart: { gte: dayStart } }, _sum: { count: true } }),
      this.prisma.securityEvent.groupBy({
        by: ['route'],
        where: { bucketStart: { gte: dayStart } },
        _sum: { count: true },
        orderBy: { _sum: { count: 'desc' } },
        take: 5,
      }),
      this.totpState(adminId),
      this.retentionNotice(),
    ]);
    const sum = (rows: Array<{ kind: string; _sum: { count: number | null } }>) =>
      Object.fromEntries(rows.map((r) => [r.kind, Number(r._sum.count ?? 0)]));
    const counts = sum(windowRows) as Partial<Record<SecurityEventKind, number>>;
    const last24h = sum(dayRows) as Partial<Record<SecurityEventKind, number>>;

    const titles: Record<SecurityEventKind, { title: string; detail: (n: number, limit: number, windowMinutes: number) => string }> = {
      LOGIN_FAILED: {
        title: 'محاولات دخول فاشلة كتير',
        detail: (n, limit, w) => `${n} محاولة دخول فاشلة في آخر ${w} دقيقة (الحد ${limit}). يمكن حد بيجرّب باسوردات على حسابات العيادات.`,
      },
      ADMIN_LOGIN_FAILED: {
        title: 'محاولات دخول على حساب الإدارة',
        detail: (n, limit, w) =>
          `${n} محاولة فاشلة على دخول الإدارة في آخر ${w} دقيقة (الحد ${limit}). الحساب ده بيفتح بيانات كل العيادات.`,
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
        detail: (n, limit, w) =>
          `${n} طلب اترفض بحد السرعة في آخر ${w} دقيقة (الحد ${limit}). يمكن فيه محاولة إغراق أو سكربت بيلف على الموقع.`,
      },
    };

    const tripped = SECURITY_EVENT_KINDS.flatMap((kind) => {
      const limit = thresholds.alertOn[kind];
      const n = counts[kind] ?? 0;
      if (!limit || n < limit) return [];
      const copy = titles[kind];
      return [
        {
          code: kind,
          severity: kind === 'ADMIN_LOGIN_FAILED' || kind === 'ADMIN_TOTP_FAILED' ? 'ERROR' : 'WARNING',
          title: copy.title,
          detail: copy.detail(n, limit, thresholds.windowMinutes),
        },
      ];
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
      retention,
    };
  }

  /**
   * «حذف مجدول»: the notice the retention job writes before it deletes anything, read back from the audit log it wrote
   * it to.
   *
   * It is here because the job's other channel is a push, and a push that lands on no registered phone is a warning
   * nobody ever saw. The panel asks the same table the job writes to, so the two cannot disagree: a notice with no
   * newer deletion is a deletion still coming, and a notice with one after it is history.
   */
  private async retentionNotice() {
    const [notice, done] = await Promise.all([
      this.prisma.auditLog.findFirst({
        where: { action: RETENTION_NOTICE_ACTION },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true, metadata: true },
      }),
      this.prisma.auditLog.findFirst({
        where: { action: RETENTION_DELETED_ACTION },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
    ]);
    if (!notice || (done && done.createdAt > notice.createdAt)) {
      return { pending: false as const, lastDeletedAt: done?.createdAt.toISOString() ?? null };
    }
    const counts = (notice.metadata ?? {}) as Record<string, unknown>;
    const dueAt = new Date(notice.createdAt.getTime() + RETENTION_NOTICE_DAYS * 86_400_000);
    return {
      pending: true as const,
      noticedAt: notice.createdAt.toISOString(),
      deletesAt: dueAt.toISOString(),
      daysLeft: Math.max(0, Math.ceil((dueAt.getTime() - Date.now()) / 86_400_000)),
      counts: {
        bookings: Number(counts.bookings ?? 0),
        messages: Number(counts.messages ?? 0),
        accounts: Number(counts.accounts ?? 0),
      },
    };
  }

  async logout(token?: string) {
    if (token)
      await this.prisma.platformAdminSession.updateMany({
        where: { tokenHash: digest(token), revokedAt: null },
        data: { revokedAt: new Date() },
      });
  }
}
