import { BadRequestException, Injectable } from '@nestjs/common';
import { AuditActorType, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  CLINIC_PLANS,
  PLAN_FEATURES_AR,
  PLAN_FEATURES_MAX,
  PLAN_NAME_AR,
  PLAN_NAME_MAX,
  PLAN_SETTINGS_ID,
  TRIAL_DAYS_DEFAULT,
  TRIAL_DAYS_MAX,
  TRIAL_DAYS_MIN,
  buildPlanLevels,
  planLevelOf,
  reportsUpgradeMessage,
  type ClinicPlanKey,
  type PlanLevel,
} from './plan-settings.defaults';
import type { UpdatePlanSettingsDto } from './plan-settings.dto';

/** One field that moved in a save: what it is called, what it was, and what it became. */
type FieldChange = { entityType: string; entityId: string; field: string; from: unknown; to: unknown };

const text = (value: string | null | undefined): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
};

/**
 * «خطط العيادة»: the three levels, their Arabic words, and how long a clinic's trial runs.
 *
 * Two tables, one idea. `plan_settings` is the platform's own row (trial length, and whether prices may show on the
 * site); `clinic_plan_settings` is one row per level, so the words a level carries belong to the level instead of
 * sitting in a document beside it. The monthly price of a package is not here: it lives on the stage that sells it, in
 * «المراحل والميزات», so one number has one home and «الإيراد المتوقع» adds up the price a clinic is actually offered.
 *
 * Every save writes one audit row per field that actually moved, with the value before, the value after, and the reason
 * he typed, so «مين غيّر، إيه القيمة قبل وبعد» is answered from the log rather than from this service.
 */
@Injectable()
export class PlanSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  /** What every screen reads: the trial length in days, whether prices show, and the three levels in climbing order. */
  async read(): Promise<{ trialDays: number; showPricesOnSite: boolean; levels: PlanLevel[] }> {
    const [settings, rows] = await Promise.all([
      this.prisma.planSettings.findUnique({ where: { id: PLAN_SETTINGS_ID } }),
      this.prisma.clinicPlanSettings.findMany(),
    ]);
    return {
      trialDays: typeof settings?.trialDays === 'number' ? settings.trialDays : TRIAL_DAYS_DEFAULT,
      showPricesOnSite: settings?.showPricesOnSite ?? false,
      levels: buildPlanLevels(rows),
    };
  }

  /**
   * The panel's copy: the same values, plus what the shipped default is and the limits a save is checked against, so the
   * screen can say «لو سبتها فاضية: ٢٨ يوم» instead of leaving him to guess.
   */
  async readForAdmin() {
    const [settings, rows] = await Promise.all([
      this.prisma.planSettings.findUnique({ where: { id: PLAN_SETTINGS_ID } }),
      this.prisma.clinicPlanSettings.findMany(),
    ]);
    const levels = buildPlanLevels(rows);
    return {
      trialDays: typeof settings?.trialDays === 'number' ? settings.trialDays : TRIAL_DAYS_DEFAULT,
      trialDaysDefault: TRIAL_DAYS_DEFAULT,
      trialDaysIsDefault: typeof settings?.trialDays !== 'number',
      showPricesOnSite: settings?.showPricesOnSite ?? false,
      showPricesOnSiteDefault: false,
      levels: levels.map((level) => {
        const row = rows.find((candidate) => candidate.plan === level.plan);
        return {
          ...level,
          nameIsDefault: !text(row?.nameAr),
          featuresIsDefault: !text(row?.featuresAr),
        };
      }),
      limits: {
        trialDaysMin: TRIAL_DAYS_MIN,
        trialDaysMax: TRIAL_DAYS_MAX,
        nameMax: PLAN_NAME_MAX,
        featuresMax: PLAN_FEATURES_MAX,
      },
    };
  }

  /**
   * What the site may say out loud. The names and the descriptions are always readable — they are how a clinic knows
   * what it is signing up to — and `pricesVisible` is the one switch that decides whether a price may be shown at all.
   * The price itself is not on a level any more; the stage that sells it carries it.
   */
  async readPublic() {
    const { trialDays, showPricesOnSite, levels } = await this.read();
    return {
      trialDays,
      pricesVisible: showPricesOnSite,
      levels: levels.map((level) => ({
        plan: level.plan,
        nameAr: level.nameAr,
        featuresAr: level.featuresAr,
      })),
    };
  }

  /** The sentence a clinic on the free level reads when it opens reports, built from the level that opens them. */
  async reportsUpgradeMessage(): Promise<string> {
    const { levels } = await this.read();
    return reportsUpgradeMessage(levels);
  }

  /** One level by key, for a screen that needs only its name (the clinic's card). */
  async level(plan: ClinicPlanKey): Promise<PlanLevel> {
    const { levels } = await this.read();
    return planLevelOf(levels, plan);
  }

  /**
   * One save. Only what the panel sent is touched and each changed field is written to the audit log with its before
   * and after. The price of a package is not saved here any more: it is written in «المراحل والميزات», where the number
   * a clinic is offered lives.
   */
  async update(adminId: string, dto: UpdatePlanSettingsDto) {
    const before = await this.readForAdmin();
    const reason = text(dto.reason);
    const changes: FieldChange[] = [];
    const platform: Prisma.PlanSettingsUpdateInput = {};
    const platformCreate: Prisma.PlanSettingsCreateInput = { id: PLAN_SETTINGS_ID };

    if (dto.trialDays !== undefined) {
      // Clearing a trial that was never set is not a change: it would put «28 → 28» in the log for a save that moved
      // nothing. A number equal to the effective value is not one either, whatever the row happens to store.
      const moves = dto.trialDays === null ? !before.trialDaysIsDefault : dto.trialDays !== before.trialDays;
      if (moves) {
        platform.trialDays = dto.trialDays;
        platformCreate.trialDays = dto.trialDays;
        changes.push({
          entityType: 'PlanSettings',
          entityId: PLAN_SETTINGS_ID,
          field: 'trialDays',
          from: before.trialDays,
          to: dto.trialDays ?? TRIAL_DAYS_DEFAULT,
        });
      }
    }

    const levelWrites: { plan: ClinicPlanKey; nameAr: string | null; featuresAr: string | null }[] = [];
    for (const incoming of dto.levels ?? []) {
      const plan = incoming.plan;
      if (!CLINIC_PLANS.includes(plan)) throw new BadRequestException('فيه مستوى مش معروف.');
      const current = planLevelOf(before.levels, plan);
      const currentRow = before.levels.find((level) => level.plan === plan)!;
      const nameAr = incoming.nameAr === undefined ? (currentRow.nameIsDefault ? null : current.nameAr) : text(incoming.nameAr);
      const featuresAr =
        incoming.featuresAr === undefined ? (currentRow.featuresIsDefault ? null : current.featuresAr) : text(incoming.featuresAr);

      if (incoming.nameAr !== undefined && (nameAr ?? PLAN_NAME_AR[plan]) !== current.nameAr) {
        changes.push({
          entityType: 'ClinicPlanSettings',
          entityId: plan,
          field: 'nameAr',
          from: current.nameAr,
          to: nameAr ?? PLAN_NAME_AR[plan],
        });
      }
      if (incoming.featuresAr !== undefined && (featuresAr ?? PLAN_FEATURES_AR[plan]) !== current.featuresAr) {
        changes.push({
          entityType: 'ClinicPlanSettings',
          entityId: plan,
          field: 'featuresAr',
          from: current.featuresAr,
          to: featuresAr ?? PLAN_FEATURES_AR[plan],
        });
      }
      const touched = incoming.nameAr !== undefined || incoming.featuresAr !== undefined;
      if (touched) levelWrites.push({ plan, nameAr, featuresAr });
    }

    if (!changes.length) return { ...before, changed: 0 };

    await this.prisma.$transaction(async (tx) => {
      if (Object.keys(platform).length) {
        await tx.planSettings.upsert({
          where: { id: PLAN_SETTINGS_ID },
          create: { ...platformCreate, updatedBy: adminId },
          update: { ...platform, updatedBy: adminId },
        });
      }
      for (const row of levelWrites) {
        await tx.clinicPlanSettings.upsert({
          where: { plan: row.plan },
          create: {
            plan: row.plan,
            nameAr: row.nameAr,
            featuresAr: row.featuresAr,
            updatedBy: adminId,
          },
          update: { nameAr: row.nameAr, featuresAr: row.featuresAr, updatedBy: adminId },
        });
      }
      for (const change of changes) {
        await tx.auditLog.create({
          data: {
            actorType: AuditActorType.ADMIN,
            action: change.entityType === 'PlanSettings' ? 'PLAN_SETTINGS_UPDATED' : 'CLINIC_PLAN_SETTINGS_UPDATED',
            entityType: change.entityType,
            entityId: change.entityId,
            reason,
            metadata: {
              platformAdminId: adminId,
              field: change.field,
              from: change.from as Prisma.InputJsonValue,
              to: change.to as Prisma.InputJsonValue,
            },
          },
        });
      }
    });

    return { ...(await this.readForAdmin()), changed: changes.length };
  }
}
