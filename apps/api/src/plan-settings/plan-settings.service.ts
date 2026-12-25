import { BadRequestException, Injectable } from '@nestjs/common';
import { AuditActorType, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  CLINIC_PLANS,
  PLAN_FEATURES_AR,
  PLAN_FEATURES_MAX,
  PLAN_NAME_AR,
  PLAN_NAME_MAX,
  PLAN_PRICE_MAX_EGP,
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

/** The clinic count per level, as Prisma answers a groupBy, narrowed to what this file reads. */
type PlanCount = { plan: ClinicPlanKey; _count: { _all: number } };

/**
 * The monthly total the plans add up to at today's clinic count, and the levels whose price is still missing while
 * clinics sit on them. Nothing here charges anyone: it is the arithmetic behind «الإيراد المتوقع», and an unset price
 * makes the total incomplete rather than zero.
 */
function expectedRevenue(levels: readonly PlanLevel[], counts: readonly PlanCount[]) {
  const perPlan = CLINIC_PLANS.map((plan) => {
    const level = levels.find((row) => row.plan === plan)!;
    return {
      plan,
      nameAr: level.nameAr,
      clinics: counts.find((row) => row.plan === plan)?._count._all ?? 0,
      monthlyPriceEgp: level.monthlyPriceEgp,
    };
  });
  const priced = perPlan.filter((row) => typeof row.monthlyPriceEgp === 'number');
  return {
    perPlan,
    expectedMonthlyEgp: priced.reduce((sum, row) => sum + (row.monthlyPriceEgp ?? 0) * row.clinics, 0),
    missingPrice: perPlan.filter((row) => row.monthlyPriceEgp === null && row.clinics > 0).map((row) => row.plan),
  };
}

const text = (value: string | null | undefined): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
};

/**
 * «خطط العيادة»: the three levels, their Arabic words and their monthly price, and how long a clinic's trial runs.
 *
 * Two tables, one idea. `plan_settings` is the platform's own row (trial length, and whether prices may show on the
 * site); `clinic_plan_settings` is one row per level, so a price belongs to the level it is charged for instead of
 * sitting in a document beside it. Nothing here decides what a clinic is charged in practice — that is still the plan
 * on the organisation — these are the words and the numbers the panel and the site read out.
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
    const [settings, rows, counts] = await Promise.all([
      this.prisma.planSettings.findUnique({ where: { id: PLAN_SETTINGS_ID } }),
      this.prisma.clinicPlanSettings.findMany(),
      this.prisma.organization.groupBy({ by: ['plan'], _count: { _all: true } }),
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
          priceIsSet: typeof level.monthlyPriceEgp === 'number',
        };
      }),
      /**
       * What the prices add up to: the clinics on each level times that level's monthly price. A level with clinics and
       * no price is named instead of being counted as zero, so the total is never a number that quietly leaves a
       * paying clinic out. This is the only place a price is used as a number rather than printed as words.
       */
      revenue: expectedRevenue(levels, counts),
      limits: {
        trialDaysMin: TRIAL_DAYS_MIN,
        trialDaysMax: TRIAL_DAYS_MAX,
        priceMaxEgp: PLAN_PRICE_MAX_EGP,
        nameMax: PLAN_NAME_MAX,
        featuresMax: PLAN_FEATURES_MAX,
      },
    };
  }

  /**
   * What the site may say out loud. The names and the descriptions are always readable — they are how a clinic knows
   * what it is signing up to — and the prices are carried only while «إظهار الأسعار على الموقع» is on, because until he
   * turns it on they are not final and a number on the page is a promise.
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
        monthlyPriceEgp: showPricesOnSite ? level.monthlyPriceEgp : null,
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
   * One save. Only what the panel sent is touched, each changed field is written to the audit log with its before and
   * after, and a price change without a written reason is refused: a monthly price is the one value here that reaches a
   * clinic as money, so the log has to say why it moved.
   */
  async update(adminId: string, dto: UpdatePlanSettingsDto) {
    const before = await this.readForAdmin();
    const reason = text(dto.reason);
    const changes: FieldChange[] = [];
    const platform: Prisma.PlanSettingsUpdateInput = {};
    const platformCreate: Prisma.PlanSettingsCreateInput = { id: PLAN_SETTINGS_ID };

    if (dto.trialDays !== undefined) {
      const next = dto.trialDays === null ? null : dto.trialDays;
      // Clearing a trial that was never set is not a change: it would put «28 → 28» in the log for a save that moved
      // nothing. A number equal to the effective value is not one either, whatever the row happens to store.
      const moves = next === null ? !before.trialDaysIsDefault : next !== before.trialDays;
      if (moves) {
        platform.trialDays = next;
        platformCreate.trialDays = next;
        changes.push({
          entityType: 'PlanSettings',
          entityId: PLAN_SETTINGS_ID,
          field: 'trialDays',
          from: before.trialDays,
          to: next ?? TRIAL_DAYS_DEFAULT,
        });
      }
    }
    if (dto.showPricesOnSite !== undefined && dto.showPricesOnSite !== before.showPricesOnSite) {
      platform.showPricesOnSite = dto.showPricesOnSite;
      platformCreate.showPricesOnSite = dto.showPricesOnSite;
      changes.push({
        entityType: 'PlanSettings',
        entityId: PLAN_SETTINGS_ID,
        field: 'showPricesOnSite',
        from: before.showPricesOnSite,
        to: dto.showPricesOnSite,
      });
    }

    const levelWrites: { plan: ClinicPlanKey; nameAr: string | null; featuresAr: string | null; monthlyPriceEgp: number | null }[] = [];
    for (const incoming of dto.levels ?? []) {
      const plan = incoming.plan;
      if (!CLINIC_PLANS.includes(plan)) throw new BadRequestException('فيه مستوى مش معروف.');
      const current = planLevelOf(before.levels, plan);
      const currentRow = before.levels.find((level) => level.plan === plan)!;
      const nameAr = incoming.nameAr === undefined ? (currentRow.nameIsDefault ? null : current.nameAr) : text(incoming.nameAr);
      const featuresAr =
        incoming.featuresAr === undefined ? (currentRow.featuresIsDefault ? null : current.featuresAr) : text(incoming.featuresAr);
      const price = incoming.monthlyPriceEgp === undefined ? current.monthlyPriceEgp : (incoming.monthlyPriceEgp as number | null);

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
      if (price !== current.monthlyPriceEgp) {
        changes.push({
          entityType: 'ClinicPlanSettings',
          entityId: plan,
          field: 'monthlyPriceEgp',
          from: current.monthlyPriceEgp,
          to: price,
        });
      }
      const touched = incoming.nameAr !== undefined || incoming.featuresAr !== undefined || incoming.monthlyPriceEgp !== undefined;
      if (touched) levelWrites.push({ plan, nameAr, featuresAr, monthlyPriceEgp: price });
    }

    const priceMoved = changes.some((change) => change.field === 'monthlyPriceEgp');
    if (priceMoved && !reason) throw new BadRequestException('تغيير سعر مستوى لازم معاه سبب مكتوب، بيتسجل في سجل المراجعة.');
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
            monthlyPriceEgp: row.monthlyPriceEgp,
            updatedBy: adminId,
          },
          update: { nameAr: row.nameAr, featuresAr: row.featuresAr, monthlyPriceEgp: row.monthlyPriceEgp, updatedBy: adminId },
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
