import { ConflictException, HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service';
import { recordSecurityEvent } from '../common/security-events';

const SESSION_HOURS = 12;
const MOBILE_ACCESS_MINUTES = 30;
const REFRESH_DAYS = 30;
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

// Real argon2 hash of a random string, only used to burn the same CPU time as a real check.
const DUMMY_HASH = argon2.hash(randomBytes(16).toString('hex'));

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  // Per-account brute-force guard, independent of client IP (which a proxy chain can blur or a caller can spoof).
  private readonly failedLogins = new Map<string, { count: number; resetAt: number }>();
  private loginKey(identifier: string) { return identifier.trim().toLowerCase(); }
  private assertNotLocked(key: string, ip?: string) {
    const e = this.failedLogins.get(key);
    if (e && e.resetAt <= Date.now()) this.failedLogins.delete(key);
    else if (e && e.count >= 10) {
      recordSecurityEvent('LOGIN_LOCKED', '/api/v1/auth/login', ip);
      throw new HttpException('Too many failed attempts; retry later', HttpStatus.TOO_MANY_REQUESTS);
    }
  }
  private noteFailure(key: string) {
    if (this.failedLogins.size > 5000) this.failedLogins.clear();
    const e = this.failedLogins.get(key);
    if (!e || e.resetAt <= Date.now()) this.failedLogins.set(key, { count: 1, resetAt: Date.now() + 15 * 60_000 });
    else e.count += 1;
  }

  async login(identifier: string, password: string, mobile = false, ip?: string) {
    const lockKey = this.loginKey(identifier);
    this.assertNotLocked(lockKey, ip);
    const normalized = identifier.trim().toLowerCase();
    const user = await this.prisma.user.findFirst({
      where: { OR: [{ email: { equals: normalized, mode: 'insensitive' } }, { phone: identifier.trim() }] },
      select: { id: true, email: true, phone: true, displayName: true, passwordHash: true, status: true,
        memberships: { where: { status: 'ACTIVE' }, select: { id: true, organizationId: true, branchId: true, role: true, status: true, branch: { select: { name: true } }, organization: { select: { name: true, type: true, verificationStatus: true } } } } },
    });
    if (!user || user.status !== 'ACTIVE' || !user.passwordHash) {
      await argon2.verify(await DUMMY_HASH, password).catch(() => false); // equalize timing, avoid user enumeration
      this.noteFailure(lockKey);
      recordSecurityEvent('LOGIN_FAILED', '/api/v1/auth/login', ip);
      throw new UnauthorizedException('Invalid credentials');
    }
    const valid = await argon2.verify(user.passwordHash, password).catch(() => false);
    if (!valid) { this.noteFailure(lockKey); recordSecurityEvent('LOGIN_FAILED', '/api/v1/auth/login', ip); throw new UnauthorizedException('Invalid credentials'); }
    this.failedLogins.delete(lockKey);

    const { passwordHash: _passwordHash, memberships, ...rest } = user;
    // The panel labels each membership with its branch; a null branch means the whole clinic.
    const safeUser = { ...rest, memberships: memberships.map(({ branch, ...m }) => ({ ...m, branchName: branch?.name ?? null })) };
    if (mobile) {
      const issued = await this.issueMobileSession(user.id, randomUUID());
      return { ...issued, user: safeUser };
    }
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000);
    await this.prisma.authSession.create({ data: { userId: user.id, tokenHash: hashToken(token), expiresAt } });
    return { token, expiresAt, user: safeUser };
  }

  /** Short-lived access session plus a rotating refresh token, both tied to one family. */
  private async issueMobileSession(userId: string, familyId: string) {
    const token = randomBytes(32).toString('base64url');
    const refreshToken = randomBytes(48).toString('base64url');
    const expiresAt = new Date(Date.now() + MOBILE_ACCESS_MINUTES * 60_000);
    await this.prisma.$transaction([
      this.prisma.authSession.create({ data: { userId, tokenHash: hashToken(token), expiresAt, familyId } }),
      this.prisma.refreshToken.create({ data: { userId, familyId, tokenHash: hashToken(refreshToken), expiresAt: new Date(Date.now() + REFRESH_DAYS * 86_400_000) } }),
    ]);
    return { token, expiresAt, refreshToken };
  }

  /** Rotates the refresh token. Presenting an already-rotated token means theft or a replay: revoke the whole family. */
  async refresh(refreshToken: string) {
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(refreshToken) }, include: { user: { select: { status: true } } } });
    if (!row || row.user.status !== 'ACTIVE') throw new UnauthorizedException('Invalid refresh token');
    if (row.revokedAt) { await this.revokeFamily(row.familyId); throw new UnauthorizedException('Invalid refresh token'); }
    if (row.expiresAt <= new Date()) throw new UnauthorizedException('Invalid refresh token');
    const claimed = await this.prisma.refreshToken.updateMany({ where: { id: row.id, revokedAt: null }, data: { revokedAt: new Date() } });
    if (claimed.count !== 1) { await this.revokeFamily(row.familyId); throw new UnauthorizedException('Invalid refresh token'); }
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

  async changePassword(userId: string, currentPassword: string, newPassword: string, currentToken?: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, passwordHash: true } });
    if (!user?.passwordHash) throw new UnauthorizedException('Invalid credentials');
    const valid = await argon2.verify(user.passwordHash, currentPassword).catch(() => false);
    if (!valid) throw new UnauthorizedException('Invalid credentials');
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: user.id }, data: { passwordHash: await argon2.hash(newPassword) } }),
      // Revoke every other browser session and all mobile refresh tokens; the session that changed the password stays.
      this.prisma.authSession.updateMany({ where: { userId: user.id, revokedAt: null, ...(currentToken ? { tokenHash: { not: hashToken(currentToken) } } : {}) }, data: { revokedAt: now } }),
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
      select: { id: true, memberships: { where: { status: 'ACTIVE' }, select: { organizationId: true, role: true, organization: { select: { name: true } } } } },
    });
    if (!user) throw new UnauthorizedException('Session expired or invalid');
    const blockers: Array<{ code: string; organizationName: string; message: string }> = [];
    for (const membership of user.memberships.filter((m) => m.role === 'OWNER')) {
      const otherOwners = await this.prisma.organizationMembership.count({ where: { organizationId: membership.organizationId, role: 'OWNER', status: 'ACTIVE', userId: { not: userId } } });
      if (otherOwners > 0) continue;
      const clinicName = membership.organization.name;
      const live = await this.prisma.booking.count({
        where: { branchService: { branch: { organizationId: membership.organizationId } }, status: { in: ['PENDING', 'CONFIRMED', 'CHECKED_IN'] }, OR: [{ confirmedStartAt: { gte: new Date() } }, { confirmedStartAt: null, preferredStartAt: { gte: new Date() } }] },
      });
      blockers.push(live > 0
        ? { code: 'SOLE_OWNER_WITH_LIVE_BOOKINGS', organizationName: clinicName, message: `إنت المالك الوحيد لـ«${clinicName}» وفيه ${live} حجز جاي على العيادة. لو الحساب اتمسح، الحجوزات دي هتفضل من غير مالك. انقل ملكية العيادة لحساب تاني، أو كلم الدعم.` }
        : { code: 'SOLE_OWNER', organizationName: clinicName, message: `إنت المالك الوحيد لـ«${clinicName}». حذف الحساب بيسيب العيادة من غير مالك. انقل الملكية لحساب تاني، أو كلم الدعم.` });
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
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId }, select: { id: true } });
      if (!user) throw new UnauthorizedException('Session expired or invalid');
      await tx.auditLog.create({ data: { actorUserId: null, actorType: 'SYSTEM', action: 'USER_ACCOUNT_DELETED', entityType: 'USER', entityId: userId, metadata: { deletedBy: 'SELF_SERVICE' } } });
      await tx.user.delete({ where: { id: userId } });
      return { deleted: true };
    }, { timeout: 10000 });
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
