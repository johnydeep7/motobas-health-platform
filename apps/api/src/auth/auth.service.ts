import { BadRequestException, ConflictException, HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service';
import { PlatformRulesService } from '../platform-rules/platform-rules.service';
import { recordSecurityEvent } from '../common/security-events';
import { LoginThrottle } from './login-throttle';
import { passwordProblem } from './password-policy';

const SESSION_HOURS = 12;
const MOBILE_ACCESS_MINUTES = 30;
const REFRESH_DAYS = 30;
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

// Real argon2 hash of a random string, only used to burn the same CPU time as a real check.
const DUMMY_HASH = argon2.hash(randomBytes(16).toString('hex'));

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rules: PlatformRulesService,
  ) {}

  // Brute-force guard, keyed on the address and the account together. See LoginThrottle: an account-wide hard lock
  // let a stranger lock a clinic out of its own panel by failing ten logins every quarter of an hour.
  private readonly throttle = new LoginThrottle();
  private loginKey(identifier: string) {
    return identifier.trim().toLowerCase();
  }

  async login(identifier: string, password: string, mobile = false, address = '') {
    const lockKey = this.loginKey(identifier);
    let waitMs = 0;
    try {
      waitMs = this.throttle.gate(lockKey, address);
    } catch (error) {
      // A refusal is what the security watch counts; the throttle itself stays free of side effects.
      recordSecurityEvent('LOGIN_LOCKED', '/api/v1/auth/login', address);
      throw error;
    }
    if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
    const normalized = identifier.trim().toLowerCase();
    const user = await this.prisma.user.findFirst({
      where: { OR: [{ email: { equals: normalized, mode: 'insensitive' } }, { phone: identifier.trim() }] },
      select: {
        id: true,
        email: true,
        phone: true,
        displayName: true,
        passwordHash: true,
        status: true,
        passwordChangeRequired: true,
        memberships: {
          where: { status: 'ACTIVE' },
          select: {
            id: true,
            organizationId: true,
            branchId: true,
            role: true,
            status: true,
            branch: { select: { name: true } },
            organization: { select: { name: true, type: true, verificationStatus: true } },
          },
        },
      },
    });
    if (!user || user.status !== 'ACTIVE' || !user.passwordHash) {
      await argon2.verify(await DUMMY_HASH, password).catch(() => false); // equalize timing, avoid user enumeration
      this.throttle.noteFailure(lockKey, address);
      recordSecurityEvent('LOGIN_FAILED', '/api/v1/auth/login', address);
      throw new UnauthorizedException({ code: 'AUTH_INVALID_CREDENTIALS', message: 'Invalid credentials' });
    }
    const valid = await argon2.verify(user.passwordHash, password).catch(() => false);
    if (!valid) {
      this.throttle.noteFailure(lockKey, address);
      recordSecurityEvent('LOGIN_FAILED', '/api/v1/auth/login', address);
      throw new UnauthorizedException({ code: 'AUTH_INVALID_CREDENTIALS', message: 'Invalid credentials' });
    }
    this.throttle.noteSuccess(lockKey, address);

    const { passwordHash: _passwordHash, memberships, ...rest } = user;
    // The panel labels each membership with its branch; a null branch means the whole clinic.
    const safeUser = { ...rest, memberships: memberships.map(({ branch, ...m }) => ({ ...m, branchName: branch?.name ?? null })) };
    if (mobile) {
      const issued = await this.issueMobileSession(user.id, randomUUID());
      return { ...issued, user: safeUser };
    }
    const { token, expiresAt } = await this.issueBrowserSession(user.id);
    return { token, expiresAt, user: safeUser };
  }

  /**
   * One browser session, issued the same way everywhere: a login, and a patient who just opened an account. The token
   * is the only thing that differs between the two, so a second copy of the expiry or the hashing would be a second
   * thing to keep right.
   */
  private async issueBrowserSession(userId: string) {
    const token = randomBytes(32).toString('base64url');
    const hours = await this.rules
      .get()
      .then((rules) => rules.sessionHours)
      .catch(() => SESSION_HOURS);
    const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000);
    await this.prisma.authSession.create({ data: { userId, tokenHash: hashToken(token), expiresAt } });
    return { token, expiresAt };
  }

  /**
   * The session a person holds after opening their own account, with the same user shape a login answers: the patient
   * page signs them in on the spot instead of asking for the password they just typed.
   */
  async sessionForUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        phone: true,
        displayName: true,
        passwordChangeRequired: true,
        memberships: {
          where: { status: 'ACTIVE' },
          select: { id: true, organizationId: true, branchId: true, role: true, branch: { select: { name: true } } },
        },
      },
    });
    if (!user) throw new UnauthorizedException({ code: 'AUTH_ACCOUNT_NOT_FOUND', message: 'Account not found' });
    const { memberships, ...rest } = user;
    return {
      ...(await this.issueBrowserSession(userId)),
      user: { ...rest, memberships: memberships.map(({ branch, ...m }) => ({ ...m, branchName: branch?.name ?? null })) },
    };
  }

  /**
   * Ends one browser session by its token. Used where a login was correct but the account is not the kind that page
   * serves: a staff account at the patient page, for instance, must not be left holding a session it did not get in by.
   */
  async revokeSession(token: string) {
    await this.prisma.authSession.updateMany({ where: { tokenHash: hashToken(token), revokedAt: null }, data: { revokedAt: new Date() } });
  }

  /** Short-lived access session plus a rotating refresh token, both tied to one family. */
  private async issueMobileSession(userId: string, familyId: string) {
    const token = randomBytes(32).toString('base64url');
    const refreshToken = randomBytes(48).toString('base64url');
    const expiresAt = new Date(Date.now() + MOBILE_ACCESS_MINUTES * 60_000);
    await this.prisma.$transaction([
      this.prisma.authSession.create({ data: { userId, tokenHash: hashToken(token), expiresAt, familyId } }),
      this.prisma.refreshToken.create({
        data: { userId, familyId, tokenHash: hashToken(refreshToken), expiresAt: new Date(Date.now() + REFRESH_DAYS * 86_400_000) },
      }),
    ]);
    return { token, expiresAt, refreshToken };
  }

  /** Rotates the refresh token. Presenting an already-rotated token means theft or a replay: revoke the whole family. */
  async refresh(refreshToken: string) {
    const row = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
      include: { user: { select: { status: true } } },
    });
    if (!row || row.user.status !== 'ACTIVE')
      throw new UnauthorizedException({ code: 'AUTH_INVALID_REFRESH_TOKEN', message: 'Invalid refresh token' });
    if (row.revokedAt) {
      await this.revokeFamily(row.familyId);
      throw new UnauthorizedException({ code: 'AUTH_INVALID_REFRESH_TOKEN', message: 'Invalid refresh token' });
    }
    if (row.expiresAt <= new Date())
      throw new UnauthorizedException({ code: 'AUTH_INVALID_REFRESH_TOKEN', message: 'Invalid refresh token' });
    const claimed = await this.prisma.refreshToken.updateMany({ where: { id: row.id, revokedAt: null }, data: { revokedAt: new Date() } });
    if (claimed.count !== 1) {
      await this.revokeFamily(row.familyId);
      throw new UnauthorizedException({ code: 'AUTH_INVALID_REFRESH_TOKEN', message: 'Invalid refresh token' });
    }
    await this.prisma.authSession.updateMany({ where: { familyId: row.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
    return this.issueMobileSession(row.userId, row.familyId);
  }

  private async revokeFamily(familyId: string) {
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.refreshToken.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: now } }),
      this.prisma.authSession.updateMany({ where: { familyId, revokedAt: null }, data: { revokedAt: now } }),
    ]);
  }

  async logoutByRefresh(refreshToken: string) {
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(refreshToken) }, select: { familyId: true } });
    if (row) await this.revokeFamily(row.familyId);
  }

  /**
   * The account's own password change, from the clinic panel or the app. The same rule as everywhere else applies, and
   * the answer states it instead of silently refusing. A successful change clears the first-sign-in prompt.
   */
  async changePassword(userId: string, currentPassword: string, newPassword: string, currentToken?: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, displayName: true, passwordHash: true },
    });
    if (!user?.passwordHash) throw new UnauthorizedException({ code: 'AUTH_INVALID_CREDENTIALS', message: 'Invalid credentials' });
    const valid = await argon2.verify(user.passwordHash, currentPassword).catch(() => false);
    if (!valid) throw new UnauthorizedException({ code: 'AUTH_INVALID_CREDENTIALS', message: 'Invalid credentials' });
    const problem = passwordProblem(newPassword, user, (await this.rules.get()).passwordMinLength);
    if (problem) throw new BadRequestException(problem);
    if (newPassword === currentPassword) throw new BadRequestException('كلمة المرور الجديدة لازم تكون مختلفة عن الحالية.');
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: await argon2.hash(newPassword), passwordChangeRequired: false },
      }),
      // A password the patient chose themselves ends the temporary one's reach: nobody at a clinic has seen this one,
      // so the account stops being scoped to the clinic that issued the old password and reads the whole file again.
      this.prisma.patientAccount.updateMany({
        where: { userId: user.id },
        data: {
          tempPasswordIssuedAt: null,
          tempPasswordIssuedByUserId: null,
          tempPasswordIssuedBranchId: null,
          tempPasswordIssuedOrganizationId: null,
        },
      }),
      // Revoke every other browser session and all mobile refresh tokens; the session that changed the password stays.
      this.prisma.authSession.updateMany({
        where: { userId: user.id, revokedAt: null, ...(currentToken ? { tokenHash: { not: hashToken(currentToken) } } : {}) },
        data: { revokedAt: now },
      }),
      this.prisma.refreshToken.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: now } }),
    ]);
    return { success: true };
  }

  /**
   * What deleting this account would do, in the words the app shows before anything happens. A clinic must never be
   * left without an owner, and a clinic with appointments still to come must never be left without one either, so a
   * sole owner is told to hand the clinic over first instead of losing the account and the clinic together.
   */
  async deletionImpact(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        memberships: {
          where: { status: 'ACTIVE' },
          select: { organizationId: true, role: true, organization: { select: { name: true } } },
        },
      },
    });
    if (!user) throw new UnauthorizedException({ code: 'AUTH_SESSION_EXPIRED_OR_INVALID', message: 'Session expired or invalid' });
    const blockers: Array<{ code: string; organizationName: string; message: string }> = [];
    for (const membership of user.memberships.filter((m) => m.role === 'OWNER')) {
      const otherOwners = await this.prisma.organizationMembership.count({
        where: { organizationId: membership.organizationId, role: 'OWNER', status: 'ACTIVE', userId: { not: userId } },
      });
      if (otherOwners > 0) continue;
      const clinicName = membership.organization.name;
      const live = await this.prisma.booking.count({
        where: {
          branchService: { branch: { organizationId: membership.organizationId } },
          status: { in: ['PENDING', 'CONFIRMED', 'CHECKED_IN'] },
          OR: [{ confirmedStartAt: { gte: new Date() } }, { confirmedStartAt: null, preferredStartAt: { gte: new Date() } }],
        },
      });
      blockers.push(
        live > 0
          ? {
              code: 'SOLE_OWNER_WITH_LIVE_BOOKINGS',
              organizationName: clinicName,
              message: `إنت المالك الوحيد لـ«${clinicName}» وفيه ${live} حجز جاي على العيادة. لو الحساب اتمسح، الحجوزات دي هتفضل من غير مالك. انقل ملكية العيادة لحساب تاني، أو كلم الدعم.`,
            }
          : {
              code: 'SOLE_OWNER',
              organizationName: clinicName,
              message: `إنت المالك الوحيد لـ«${clinicName}». حذف الحساب بيسيب العيادة من غير مالك. انقل الملكية لحساب تاني، أو كلم الدعم.`,
            },
      );
    }
    return {
      canDelete: blockers.length === 0,
      blockers,
      memberships: user.memberships.map((m) => ({ organizationName: m.organization.name, role: m.role })),
    };
  }

  /**
   * The staff member deletes their own account. Everything that identifies them goes: the login, its sessions, the
   * refresh tokens, the device tokens, the memberships. The audit row that says an account was deleted is the only
   * thing kept, with no name, email or number in it, because the clinic needs to know why the account disappeared.
   */
  async deleteAccount(userId: string) {
    const impact = await this.deletionImpact(userId);
    if (!impact.canDelete) {
      const first = impact.blockers[0];
      throw new ConflictException({ code: first.code, message: first.message, blockers: impact.blockers });
    }
    return this.prisma.$transaction(
      async (tx) => {
        const user = await tx.user.findUnique({ where: { id: userId }, select: { id: true } });
        if (!user) throw new UnauthorizedException({ code: 'AUTH_SESSION_EXPIRED_OR_INVALID', message: 'Session expired or invalid' });
        await tx.auditLog.create({
          data: {
            actorUserId: null,
            actorType: 'SYSTEM',
            action: 'USER_ACCOUNT_DELETED',
            entityType: 'USER',
            entityId: userId,
            metadata: { deletedBy: 'SELF_SERVICE' },
          },
        });
        await tx.user.delete({ where: { id: userId } });
        return { deleted: true };
      },
      { timeout: 10000 },
    );
  }

  async logout(token: string, refreshToken?: string) {
    const session = await this.prisma.authSession.findUnique({ where: { tokenHash: hashToken(token) }, select: { familyId: true } });
    if (session?.familyId) await this.revokeFamily(session.familyId);
    else if (refreshToken) {
      const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(refreshToken) }, select: { familyId: true } });
      if (row) await this.revokeFamily(row.familyId);
    }
    await this.prisma.authSession.updateMany({ where: { tokenHash: hashToken(token), revokedAt: null }, data: { revokedAt: new Date() } });
  }
}
