import { BadRequestException, Injectable } from '@nestjs/common';
import { AuditActorType, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  CLINIC_PLANS,
  FREE_BOOKINGS_OVERAGE_PERCENT_DEFAULT,
  FREE_BOOKINGS_OVERAGE_PERCENT_MAX,
  FREE_BOOKINGS_PER_MONTH_DEFAULT,
  FREE_BOOKINGS_PER_MONTH_MAX,
  FREE_BOOKING_CAP_ACTION_DEFAULT,
  FREE_BOOKING_CAP_ACTIONS,
  FREE_BRANCH_CAP_DEFAULT,
  FREE_BRANCH_CAP_MAX,
  FREE_STAFF_CAP_DEFAULT,
  FREE_STAFF_CAP_MAX,
  FREE_PILOT_CLINICS_MAX,
  PLAN_FEATURES_AR,
  PLAN_FEATURES_MAX,
  PLAN_NAME_AR,
  PLAN_NAME_MAX,
  PLAN_SETTINGS_ID,
  SETUP_FEE_MAX_EGP,
  TRIAL_DAYS_DEFAULT,
  TRIAL_DAYS_MAX,
  TRIAL_DAYS_MIN,
  buildPlanLevels,
  freePilotText,
  planLevelOf,
  reportsUpgradeMessage,
  setupFeeText,
  type ClinicPlanKey,
  type FreeBookingCapAction,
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

  /**
   * What every screen reads: the trial length in days, whether prices show, the setup fee, how many of the first clinics
   * are free, and the three levels in climbing order.
   *
   * `setupFeeEgp` and `freePilotClinics` come back exactly as stored — a null is «غير محدد», not a zero the code invented,
   * so the panel can say nobody has set it and the site prints nothing.
   */
  async read(): Promise<{
    trialDays: number;
    showPricesOnSite: boolean;
    setupFeeEgp: number | null;
    freePilotClinics: number | null;
    /** The free stage's branch cap, with the shipped default applied. */
    freeBranchCap: number;
    /** The free stage's staff cap, with the shipped default applied. */
    freeStaffCap: number;
    /** «سقف الحجوزات»: the monthly bookings a free clinic may take, the margin past it, and what happens at the cap. */
    freeBookingsPerMonth: number;
    freeBookingsOveragePercent: number;
    freeBookingCapAction: FreeBookingCapAction;
    levels: PlanLevel[];
  }> {
    const [settings, rows] = await Promise.all([
      this.prisma.planSettings.findUnique({ where: { id: PLAN_SETTINGS_ID } }),
      this.prisma.clinicPlanSettings.findMany(),
    ]);
    return {
      trialDays: typeof settings?.trialDays === 'number' ? settings.trialDays : TRIAL_DAYS_DEFAULT,
      showPricesOnSite: settings?.showPricesOnSite ?? false,
      setupFeeEgp: typeof settings?.setupFeeEgp === 'number' ? settings.setupFeeEgp : null,
      freePilotClinics: typeof settings?.freePilotClinics === 'number' ? settings.freePilotClinics : null,
      freeBranchCap: typeof settings?.freeBranchCap === 'number' ? settings.freeBranchCap : FREE_BRANCH_CAP_DEFAULT,
      freeStaffCap: typeof settings?.freeStaffCap === 'number' ? settings.freeStaffCap : FREE_STAFF_CAP_DEFAULT,
      freeBookingsPerMonth:
        typeof settings?.freeBookingsPerMonth === 'number' ? settings.freeBookingsPerMonth : FREE_BOOKINGS_PER_MONTH_DEFAULT,
      freeBookingsOveragePercent:
        typeof settings?.freeBookingsOveragePercent === 'number'
          ? settings.freeBookingsOveragePercent
          : FREE_BOOKINGS_OVERAGE_PERCENT_DEFAULT,
      freeBookingCapAction: FREE_BOOKING_CAP_ACTIONS.includes(settings?.freeBookingCapAction as FreeBookingCapAction)
        ? (settings!.freeBookingCapAction as FreeBookingCapAction)
        : FREE_BOOKING_CAP_ACTION_DEFAULT,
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
      /** The one-time fee and the pilot count, exactly as stored: null is «غير محدد» on the panel. */
      setupFeeEgp: typeof settings?.setupFeeEgp === 'number' ? settings.setupFeeEgp : null,
      setupFeeText: setupFeeText(settings?.setupFeeEgp),
      freePilotClinics: typeof settings?.freePilotClinics === 'number' ? settings.freePilotClinics : null,
      freePilotText: freePilotText(settings?.freePilotClinics),
      freeBranchCap: typeof settings?.freeBranchCap === 'number' ? settings.freeBranchCap : FREE_BRANCH_CAP_DEFAULT,
      freeBranchCapDefault: FREE_BRANCH_CAP_DEFAULT,
      freeBranchCapIsDefault: typeof settings?.freeBranchCap !== 'number',
      freeBranchCapMax: FREE_BRANCH_CAP_MAX,
      freeStaffCap: typeof settings?.freeStaffCap === 'number' ? settings.freeStaffCap : FREE_STAFF_CAP_DEFAULT,
      freeStaffCapDefault: FREE_STAFF_CAP_DEFAULT,
      freeStaffCapIsDefault: typeof settings?.freeStaffCap !== 'number',
      freeStaffCapMax: FREE_STAFF_CAP_MAX,
      freeBookingsPerMonth:
        typeof settings?.freeBookingsPerMonth === 'number' ? settings.freeBookingsPerMonth : FREE_BOOKINGS_PER_MONTH_DEFAULT,
      freeBookingsPerMonthDefault: FREE_BOOKINGS_PER_MONTH_DEFAULT,
      freeBookingsPerMonthIsDefault: typeof settings?.freeBookingsPerMonth !== 'number',
      freeBookingsPerMonthMax: FREE_BOOKINGS_PER_MONTH_MAX,
      freeBookingsOveragePercent:
        typeof settings?.freeBookingsOveragePercent === 'number'
          ? settings.freeBookingsOveragePercent
          : FREE_BOOKINGS_OVERAGE_PERCENT_DEFAULT,
      freeBookingsOveragePercentDefault: FREE_BOOKINGS_OVERAGE_PERCENT_DEFAULT,
      freeBookingsOveragePercentIsDefault: typeof settings?.freeBookingsOveragePercent !== 'number',
      freeBookingsOveragePercentMax: FREE_BOOKINGS_OVERAGE_PERCENT_MAX,
      freeBookingCapAction: FREE_BOOKING_CAP_ACTIONS.includes(settings?.freeBookingCapAction as FreeBookingCapAction)
        ? (settings!.freeBookingCapAction as FreeBookingCapAction)
        : FREE_BOOKING_CAP_ACTION_DEFAULT,
      freeBookingCapActionDefault: FREE_BOOKING_CAP_ACTION_DEFAULT,
      freeBookingCapActionIsDefault: !FREE_BOOKING_CAP_ACTIONS.includes(settings?.freeBookingCapAction as FreeBookingCapAction),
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
        setupFeeMaxEgp: SETUP_FEE_MAX_EGP,
        freePilotClinicsMax: FREE_PILOT_CLINICS_MAX,
        freeBranchCapMax: FREE_BRANCH_CAP_MAX,
        freeStaffCapMax: FREE_STAFF_CAP_MAX,
      },
    };
  }

  /**
   * What the site may say out loud. The names and the descriptions are always readable — they are how a clinic knows
   * what it is signing up to — and `pricesVisible` is the one switch that decides whether a price may be shown at all.
   * The price itself is not on a level any more; the stage that sells it carries it.
   */
  async readPublic() {
    const { showPricesOnSite, setupFeeEgp, freePilotClinics, levels } = await this.read();
    return {
      // مفيش trialDays في الرد العام: المجاني دائم، والرقم ده بقى للوحة الإدارة بس.
      pricesVisible: showPricesOnSite,
      // The setup fee and the pilot count are commercial promises like a price, so they follow the same switch: while it
      // is off the API does not send them at all, because a number a visitor's browser holds is a number that was
      // published. «بدون رسوم تأسيس» is the decided zero and is sent as such, never as a blank.
      setupFeeEgp: showPricesOnSite ? setupFeeEgp : null,
      setupFeeText: showPricesOnSite ? setupFeeText(setupFeeEgp) : null,
      freePilotClinics: showPricesOnSite ? freePilotClinics : null,
      freePilotText: showPricesOnSite ? freePilotText(freePilotClinics) : null,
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

    // The one-time fee and the pilot count live here, beside the trial length: they are rules about what a clinic pays to
    // join and who starts free, not the price of a package, so they belong to the platform's own row and not to a stage.
    if (dto.setupFeeEgp !== undefined && dto.setupFeeEgp !== before.setupFeeEgp) {
      // A setup fee is money a clinic hands over before it earns anything, so it moves with a written reason like a
      // package price does, and the log carries the value before and after.
      if (dto.setupFeeEgp !== null && !reason) {
        throw new BadRequestException('تغيير رسوم التأسيس لازم معاه سبب مكتوب، بيتسجل في سجل المراجعة.');
      }
      platform.setupFeeEgp = dto.setupFeeEgp;
      platformCreate.setupFeeEgp = dto.setupFeeEgp;
      changes.push({
        entityType: 'PlanSettings',
        entityId: PLAN_SETTINGS_ID,
        field: 'setupFeeEgp',
        from: before.setupFeeEgp,
        to: dto.setupFeeEgp,
      });
    }

    if (dto.freePilotClinics !== undefined && dto.freePilotClinics !== before.freePilotClinics) {
      platform.freePilotClinics = dto.freePilotClinics;
      platformCreate.freePilotClinics = dto.freePilotClinics;
      changes.push({
        entityType: 'PlanSettings',
        entityId: PLAN_SETTINGS_ID,
        field: 'freePilotClinics',
        from: before.freePilotClinics,
        to: dto.freePilotClinics,
      });
    }

    // «حدود الباقة المجانية»: the two caps belong beside the trial length and the pilot count, because they are rules
    // about what a clinic gets for free, not the price of a package.
    // One list for both caps, so the two can never drift apart: the same read, the same guard, the same audit row.
    const capFields = [
      { field: 'freeBranchCap', fallback: FREE_BRANCH_CAP_DEFAULT },
      { field: 'freeStaffCap', fallback: FREE_STAFF_CAP_DEFAULT },
      { field: 'freeBookingsPerMonth', fallback: FREE_BOOKINGS_PER_MONTH_DEFAULT },
      { field: 'freeBookingsOveragePercent', fallback: FREE_BOOKINGS_OVERAGE_PERCENT_DEFAULT },
    ] as const;
    for (const { field, fallback } of capFields) {
      const next = dto[field];
      if (next === undefined || next === before[field]) continue;
      Object.assign(platform, { [field]: next });
      Object.assign(platformCreate, { [field]: next });
      changes.push({
        entityType: 'PlanSettings',
        entityId: PLAN_SETTINGS_ID,
        field,
        from: before[field],
        to: next ?? fallback,
      });
    }

    // «السلوك عند تعدي السقف»: a word rather than a number, so it is checked against the two the code knows.
    if (
      dto.freeBookingCapAction !== undefined &&
      dto.freeBookingCapAction !== null &&
      dto.freeBookingCapAction !== before.freeBookingCapAction
    ) {
      platform.freeBookingCapAction = dto.freeBookingCapAction;
      platformCreate.freeBookingCapAction = dto.freeBookingCapAction;
      changes.push({
        entityType: 'PlanSettings',
        entityId: PLAN_SETTINGS_ID,
        field: 'freeBookingCapAction',
        from: before.freeBookingCapAction,
        to: dto.freeBookingCapAction,
      });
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
