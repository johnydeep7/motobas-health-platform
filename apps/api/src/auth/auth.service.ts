import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service';

const SESSION_HOURS = 12;
const MOBILE_ACCESS_MINUTES = 30;
const REFRESH_DAYS = 30;
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

// Real argon2 hash of a random string, only used to burn the same CPU time as a real check.
const DUMMY_HASH = argon2.hash(randomBytes(16).toString('hex'));

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  async login(identifier: string, password: string, mobile = false) {
    const normalized = identifier.trim().toLowerCase();
    const user = await this.prisma.user.findFirst({
      where: { OR: [{ email: { equals: normalized, mode: 'insensitive' } }, { phone: identifier.trim() }] },
      select: { id: true, email: true, phone: true, displayName: true, passwordHash: true, status: true,
        memberships: { where: { status: 'ACTIVE' }, select: { id: true, organizationId: true, branchId: true, role: true, status: true, organization: { select: { name: true, verificationStatus: true } } } } },
    });
    if (!user || user.status !== 'ACTIVE' || !user.passwordHash) {
      await argon2.verify(await DUMMY_HASH, password).catch(() => false); // equalize timing, avoid user enumeration
      throw new UnauthorizedException('Invalid credentials');
    }
    const valid = await argon2.verify(user.passwordHash, password).catch(() => false);
    if (!valid) throw new UnauthorizedException('Invalid credentials');

    const { passwordHash: _passwordHash, ...safeUser } = user;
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
