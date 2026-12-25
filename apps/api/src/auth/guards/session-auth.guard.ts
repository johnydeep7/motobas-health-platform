import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service';

export interface AuthenticatedRequest extends Request {
  authUser?: {
    id: string;
    displayName: string;
    email: string | null;
    phone: string | null;
    passwordChangeRequired: boolean;
    memberships: Array<{
      id: string;
      organizationId: string;
      branchId: string | null;
      role: string;
      joinedAt: string;
      branchName: string | null;
      organization: { name: string; type: string; verificationStatus: string };
    }>;
  };
}
const COOKIE_NAME = 'motobas_session';
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

@Injectable()
export class SessionAuthGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const bearer = /^Bearer (\S+)$/.exec(req.get('authorization') ?? '')?.[1];
    const token = (req.cookies?.[COOKIE_NAME] as string | undefined) ?? bearer;
    if (!token || token.length < 32 || token.length > 100)
      throw new UnauthorizedException({ code: 'AUTH_AUTHENTICATION_REQUIRED', message: 'Authentication required' });
    const session = await this.prisma.authSession.findFirst({
      where: { tokenHash: hashToken(token), revokedAt: null, expiresAt: { gt: new Date() }, user: { status: 'ACTIVE' } },
      select: {
        user: {
          select: {
            id: true,
            displayName: true,
            email: true,
            phone: true,
            passwordChangeRequired: true,
            memberships: {
              where: { status: 'ACTIVE' },
              select: {
                id: true,
                organizationId: true,
                branchId: true,
                role: true,
                createdAt: true,
                branch: { select: { name: true } },
                organization: { select: { name: true, type: true, verificationStatus: true } },
              },
            },
          },
        },
      },
    });
    if (!session) throw new UnauthorizedException({ code: 'AUTH_SESSION_EXPIRED_OR_INVALID', message: 'Session expired or invalid' });
    const { memberships, ...user } = session.user;
    req.authUser = {
      ...user,
      memberships: memberships.map(({ branch, ...m }) => ({ ...m, branchName: branch?.name ?? null, joinedAt: m.createdAt.toISOString() })),
    };
    return true;
  }
}
