/**
 * «حدود الباقة»: the check every path that creates a branch or a membership calls, so the rule cannot differ between the
 * panel, the signup form and the clinic's own screen.
 *
 * The rule itself is in `clinic-limits.ts` and is pure; this file only loads what the rule needs — the clinic's stage,
 * how many branches and memberships it holds now, and the two caps as the panel has them — and turns a refusal into the
 * message the owner reads. It takes an optional Prisma client so a caller already inside a transaction counts inside the
 * same transaction, which is the difference between a cap and a suggestion.
 */
import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PlanSettingsService } from '../plan-settings/plan-settings.service';
import { checkBranchLimit, checkStaffLimit, type ClinicLimitCheck, type ClinicLimitSubject } from './clinic-limits';

/** The delegates this file reads: a transaction client and the root client both satisfy it. */
type CountableClient = Pick<Prisma.TransactionClient, 'branch' | 'organizationMembership' | 'organization'>;

@Injectable()
export class ClinicLimitsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly plans: PlanSettingsService,
  ) {}

  /**
   * The stage a clinic sits on, its two counts, and the caps. A clinic whose row cannot be read is treated as a clinic
   * with no stage, which the rule answers `allowed` — never take something away on a failed read.
   */
  private async load(
    organizationId: string,
    client?: CountableClient,
  ): Promise<{ subject: ClinicLimitSubject; caps: { freeBranchCap: number; freeStaffCap: number } }> {
    const db = client ?? this.prisma;
    const [organization, branches, members, settings] = await Promise.all([
      db.organization.findUnique({ where: { id: organizationId }, select: { plan: true, planStageKey: true } }),
      db.branch.count({ where: { organizationId } }),
      db.organizationMembership.count({ where: { organizationId, status: 'ACTIVE' } }),
      this.plans.read(),
    ]);
    return {
      subject: { stage: organization?.planStageKey ?? null, branches, members },
      caps: { freeBranchCap: settings.freeBranchCap, freeStaffCap: settings.freeStaffCap },
    };
  }

  async branchCheck(organizationId: string, client?: CountableClient): Promise<ClinicLimitCheck> {
    const { subject, caps } = await this.load(organizationId, client);
    return checkBranchLimit(subject, caps);
  }

  async staffCheck(organizationId: string, client?: CountableClient): Promise<ClinicLimitCheck> {
    const { subject, caps } = await this.load(organizationId, client);
    return checkStaffLimit(subject, caps);
  }

  /**
   * Refuses a branch the free stage may not have. The message states the number and the way forward, in the owner's
   * words, and never reads as a fault: a limit is an offer to upgrade, not an error.
   */
  async assertBranchAllowed(organizationId: string, client?: CountableClient): Promise<void> {
    const check = await this.branchCheck(organizationId, client);
    if (!check.allowed) {
      throw new BadRequestException({ code: 'BRANCH_LIMIT', messageAr: check.messageAr });
    }
  }

  async assertStaffAllowed(organizationId: string, client?: CountableClient): Promise<void> {
    const check = await this.staffCheck(organizationId, client);
    if (!check.allowed) {
      throw new BadRequestException({ code: 'STAFF_LIMIT', messageAr: check.messageAr });
    }
  }
}
