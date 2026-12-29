import { ForbiddenException } from '@nestjs/common';

/**
 * Who may do what at a laboratory, in one place.
 *
 * A laboratory is the one kind of place whose work has nothing to do with an appointment, so it needed a role of its
 * own. The role is what a lab's technician holds: the queues are his, and the catalogue, the page and the team are not.
 * Every list here is read by a guard or by a screen, so a change to who works a lab's queues is one edit, not a search
 * for every `@OrganizationRoles` that mentions it.
 */

/** The roles that work a lab's queues: the owner, the manager, and the lab's own role. */
export const LAB_WORK_ROLES = ['OWNER', 'MANAGER', 'LABORATORY'];

/** The roles that also run the place: the catalogue, the page and the team stay with them. */
export const LAB_MANAGE_ROLES = ['OWNER', 'MANAGER'];

/** True when this role may work a laboratory's requests. Exported so the check is tested on its own. */
export function canWorkLabOrders(role: string | null | undefined): boolean {
  return LAB_WORK_ROLES.includes(role ?? '');
}

/**
 * A role a laboratory may give a member. Every other place may not: a clinic has no result to hand over, and a
 * «فني معمل» at a pharmacy would be a role with no screen behind it.
 */
export function roleAllowedForType(role: string, organizationType: string): boolean {
  if (role !== 'LABORATORY') return true;
  return organizationType === 'LABORATORY';
}

/** The refusal for a role that does not belong to the place it was typed at. */
export function refuseForeignLabRole(role: string, organizationType: string) {
  if (roleAllowedForType(role, organizationType)) return;
  throw new ForbiddenException({
    code: 'MEMBERSHIP_ROLE_NOT_FOR_TYPE',
    message: 'الدور ده للمعامل بس، والمكان ده مش معمل.',
  });
}
