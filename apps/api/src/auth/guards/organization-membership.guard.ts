import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ORGANIZATION_ROLES } from './organization-roles.decorator';
import { AuthenticatedRequest } from './session-auth.guard';

@Injectable()
export class OrganizationMembershipGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<string[]>(ORGANIZATION_ROLES, [context.getHandler(), context.getClass()]);
    if (!roles?.length) return true;
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const organizationId = String(req.params.organizationId ?? '');
    const branchId = req.params.branchId ? String(req.params.branchId) : null;
    if (!organizationId || !req.authUser) throw new ForbiddenException('Organization context required');

    const allowed = req.authUser.memberships.some(
      (m) =>
        m.organizationId === organizationId &&
        roles.includes(m.role) &&
        (branchId ? m.branchId === null || m.branchId === branchId : m.branchId === null),
    );
    if (!allowed) throw new ForbiddenException('Insufficient organization permissions');
    return true;
  }
}
