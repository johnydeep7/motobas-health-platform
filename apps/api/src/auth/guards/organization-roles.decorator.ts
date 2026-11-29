import { SetMetadata } from '@nestjs/common';
export const ORGANIZATION_ROLES = 'organization_roles';
export const OrganizationRoles = (...roles: string[]) => SetMetadata(ORGANIZATION_ROLES, roles);
