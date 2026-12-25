import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';

export interface PlatformAdminRequest extends Request {
  platformAdmin?: { id: string; email: string; displayName: string };
}
export const PLATFORM_ADMIN_COOKIE = 'motobas_admin_session';
const digest = (token: string) => createHash('sha256').update(token).digest('hex');

@Injectable()
export class PlatformAdminGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<PlatformAdminRequest>();
    const bearer = /^Bearer (\S+)$/.exec(req.get('authorization') ?? '')?.[1];
    const token = (req.cookies?.[PLATFORM_ADMIN_COOKIE] as string | undefined) ?? bearer;
    if (!token || token.length < 32 || token.length > 100)
      throw new UnauthorizedException({
        code: 'ADMIN_PLATFORM_ADMINISTRATOR_AUTHENTICATION_REQUIR',
        message: 'Platform administrator authentication required',
      });
    const session = await this.prisma.platformAdminSession.findFirst({
      where: { tokenHash: digest(token), revokedAt: null, expiresAt: { gt: new Date() }, admin: { status: 'ACTIVE' } },
      select: { admin: { select: { id: true, email: true, displayName: true } } },
    });
    if (!session)
      throw new UnauthorizedException({
        code: 'ADMIN_ADMINISTRATOR_SESSION_EXPIRED_OR_INVALID',
        message: 'Administrator session expired or invalid',
      });
    req.platformAdmin = session.admin;
    return true;
  }
}
