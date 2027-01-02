import { BadRequestException, Injectable } from '@nestjs/common';
import { AuditActorType, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { invalidatePublicCache } from '../common/public-cache';
import { FEATURE_COPY, FeaturesService } from '../growth/features.service';
import { PlanSettingsService } from '../plan-settings/plan-settings.service';
import {
  FREE_BRANCH_CAP_DEFAULT,
  FREE_BRANCH_CAP_MAX,
  FREE_PILOT_CLINICS_MAX,
  FREE_STAFF_CAP_DEFAULT,
  FREE_STAFF_CAP_MAX,
  SETUP_FEE_MAX_EGP,
  freePilotText,
  setupFeeText,
} from '../plan-settings/plan-settings.defaults';
import {
  CARD_ITEMS_MAX,
  FEATURE_LINE_AR,
  FEATURE_NAME_MAX,
  FEATURE_LINE_MAX,
  FEATURE_STAGE_DEFAULT,
  STAGE_DEFAULTS,
  STAGE_NAME_MAX,
  STAGE_PRICE_MAX_EGP,
  STAGE_REASON_MAX,
  buildFeatures,
  buildStages,
  featuresOfStage,
  isFeatureKey,
  isStageKey,
  stageForPlan,
  stagePriceText,
  stageYearlyPriceText,
  stageRevenue,
  type PlanStage,
  type StageKey,
} from './plan-stages.defaults';
import type { UpdatePlanStagesDto } from './plan-stages.dto';

/** One field that moved in a save: what it is called, what it was, and what it became. */
type FieldChange = { entityType: string; entityId: string; field: string; from: unknown; to: unknown };

const text = (value: string | null | undefined): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
};

/**
 * «المراحل والميزات»: the four packages, the one list of features, and which package opens which feature.
 *
 * Two tables, one idea. `plan_stages` holds the four packages as data — his name, his order, his price, whether the
 * signup page shows it, and which clinic level a place on it carries; `plan_features` holds one row per feature with the
 * stage it opens at. A missing row reads as the shipped default in the code, so a fresh database, a rollback and a row
 * nobody saved all behave the same way, and a feature the code gains appears in the list on its own.
 *
 * Nothing here prints a percentage. A stage is its features, listed and counted; how many of a whole they are is not a
 * number the product shows anyone.
 */
@Injectable()
export class PlanStagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly plans: PlanSettingsService,
    private readonly features: FeaturesService,
  ) {}

  /** The rows as the database holds them, the trial length the plans row carries, and the one price switch. */
  private async read() {
    const [stages, features, plans] = await Promise.all([
      this.prisma.planStage.findMany(),
      this.prisma.planFeature.findMany(),
      this.plans.read(),
    ]);
    return {
      stages: buildStages(stages),
      features: buildFeatures(features),
      trialDays: plans.trialDays,
      showPricesOnSite: plans.showPricesOnSite,
      setupFeeEgp: plans.setupFeeEgp,
      freePilotClinics: plans.freePilotClinics,
      freeBranchCap: plans.freeBranchCap,
      freeStaffCap: plans.freeStaffCap,
    };
  }

  /**
   * What a visitor's page may draw: only the stages he left visible, in his order, each with its own name, its price
   * and the features that are actually in it — four of them on a card, no more.
   */
  async readPublic() {
    const { stages, features, trialDays, showPricesOnSite, setupFeeEgp, freePilotClinics } = await this.read();
    // One switch decides whether a price may be shown at all: «إظهار الأسعار على الموقع», the same switch the panel draws
    // in this tab. While it is off the price is not only hidden on the card — it is not sent at all, because a number a
    // visitor's browser holds is a number that was published. The setup fee and the pilot count are promises about money
    // too, so they follow the same switch and travel with the same answer.
    return {
      // مفيش trialDays في الرد العام: المجاني دائم ومفيش تجربة بتنتهي، فالرقم اللي بيتبني عليه الكارت فضل جوه السيرفر
      // بس. أي واجهة بتقرا trialDays من الرد العام مبقاش ليها وجود.
      showPrices: showPricesOnSite,
      setupFeeEgp: showPricesOnSite ? setupFeeEgp : null,
      setupFeeText: showPricesOnSite ? setupFeeText(setupFeeEgp) : null,
      freePilotClinics: showPricesOnSite ? freePilotClinics : null,
      freePilotText: showPricesOnSite ? freePilotText(freePilotClinics) : null,
      stages: stages
        .filter((stage) => stage.isVisible)
        .map((stage) => {
          const own = featuresOfStage(features, stage.key);
          return {
            key: stage.key,
            nameAr: stage.nameAr,
            position: stage.position,
            priceText: showPricesOnSite ? stagePriceText(stage, trialDays) : null,
            yearlyPriceText: showPricesOnSite ? stageYearlyPriceText(stage) : null,
            monthlyPriceEgp: showPricesOnSite ? stage.monthlyPriceEgp : null,
            yearlyPriceEgp: showPricesOnSite ? stage.yearlyPriceEgp : null,
            isTrial: stage.isTrial,
            items: own.slice(0, CARD_ITEMS_MAX).map((feature) => ({ key: feature.key, nameAr: feature.nameAr })),
            itemCount: own.length,
            /** More features than the card holds: the card says «وغيرها» and the rest are on the stage's own page. */
            hasMoreItems: own.length > CARD_ITEMS_MAX,
          };
        }),
    };
  }

  /**
   * The panel's copy: every stage (visible or not), every feature with its switch, how many features each stage holds,
   * the trial length, and the limits a save is checked against.
   *
   * The rows are written the first time this is asked for, so what he sees is what the database holds from then on
   * instead of a default he can never edit.
   */
  async readForAdmin() {
    await this.ensure();
    const { stages, features, trialDays, showPricesOnSite, setupFeeEgp, freePilotClinics, freeBranchCap, freeStaffCap } = await this.read();
    const switches = await this.features.map();
    // Every place, with the stage it actually sits on: the stage it was put on, or the one its level maps to. This is
    // the list the panel moves a clinic between packages from, so it is read once here instead of per stage — and it is
    // what the expected revenue is counted from, because a clinic's stage is the package it is really offered.
    const organizations = await this.prisma.organization.findMany({
      select: { id: true, name: true, plan: true, planStageKey: true },
      orderBy: { name: 'asc' },
    });
    const clinics = organizations.map((organization) => ({
      id: organization.id,
      name: organization.name,
      plan: organization.plan,
      stageKey: this.stageOf(stages, organization)?.key ?? null,
    }));
    return {
      trialDays,
      /**
       * The one switch that decides whether a price may appear on the site. It is drawn here because this is where the
       * price is written; the levels tab no longer carries it.
       */
      showPricesOnSite,
      showPricesOnSiteDefault: false,
      /**
       * The one-time setup fee and the pilot count, written from this tab beside the prices: a clinic that joins pays the
       * same fee whichever package it takes, and the first clinics are free on the top one. Both are exactly as stored —
       * null is «غير محدد» on the panel, and zero is a decided answer, not an empty field.
       */
      setupFeeEgp,
      setupFeeText: setupFeeText(setupFeeEgp),
      freePilotClinics,
      freePilotText: freePilotText(freePilotClinics),
      /**
       * «حدود الباقة المجانية»: one branch and the owner plus two staff, and the caps the rule actually reads. They sit
       * here because this is the tab that sells the stages: the limit on the free one and the price of the paid one are
       * two halves of the same decision.
       */
      freeBranchCap,
      freeBranchCapDefault: FREE_BRANCH_CAP_DEFAULT,
      freeStaffCap,
      freeStaffCapDefault: FREE_STAFF_CAP_DEFAULT,
      /**
       * «الإيراد المتوقع»: the clinics on each stage times that stage's price. A stage holding clinics with no price is
       * named rather than counted as zero, and a clinic sitting on no stage at all is counted apart instead of vanishing
       * from the total.
       */
      revenue: stageRevenue(stages, clinics),
      clinics,
      stages: stages.map((stage) => {
        const own = featuresOfStage(features, stage.key);
        return {
          ...stage,
          priceText: stagePriceText(stage, trialDays),
          yearlyPriceText: stageYearlyPriceText(stage),
          featureCount: own.length,
          enabledCount: own.filter((feature) => switches[feature.key as keyof typeof switches] === true).length,
        };
      }),
      features: features.map((feature) => ({
        ...feature,
        isEnabled: isFeatureKey(feature.key) ? switches[feature.key] === true : false,
      })),
      // The switch each feature is, in the panel's own words: the label and the long explanation he reads before
      // turning it on. A key the code no longer carries has no switch and says so instead.
      switches: features
        .filter((feature) => isFeatureKey(feature.key))
        .map((feature) => ({
          key: feature.key,
          labelAr: FEATURE_COPY[feature.key as keyof typeof FEATURE_COPY].labelAr,
          descriptionAr: FEATURE_COPY[feature.key as keyof typeof FEATURE_COPY].descriptionAr,
        })),
      limits: {
        stageNameMax: STAGE_NAME_MAX,
        stagePriceMaxEgp: STAGE_PRICE_MAX_EGP,
        featureNameMax: FEATURE_NAME_MAX,
        featureLineMax: FEATURE_LINE_MAX,
        reasonMax: STAGE_REASON_MAX,
        cardItemsMax: CARD_ITEMS_MAX,
        setupFeeMaxEgp: SETUP_FEE_MAX_EGP,
        freePilotClinicsMax: FREE_PILOT_CLINICS_MAX,
        freeBranchCapMax: FREE_BRANCH_CAP_MAX,
        freeStaffCapMax: FREE_STAFF_CAP_MAX,
      },
    };
  }

  /**
   * The one line a clinic or a doctor reads on their own account: «أنت على باقة …». The stage comes from the level the
   * place carries, so an account that existed before stages did still reads a real name instead of nothing.
   */
  async forUser(userId: string) {
    const [stages, memberships, plans] = await Promise.all([
      this.prisma.planStage.findMany(),
      this.prisma.organizationMembership.findMany({
        where: { userId, status: 'ACTIVE' },
        select: { organizationId: true, organization: { select: { name: true, plan: true, planStageKey: true } } },
      }),
      this.plans.read(),
    ]);
    const list = buildStages(stages);
    const seen = new Set<string>();
    const out: Array<{ organizationId: string; organizationName: string; stageNameAr: string; priceText: string | null }> = [];
    for (const membership of memberships) {
      if (seen.has(membership.organizationId)) continue;
      seen.add(membership.organizationId);
      const stage = this.stageOf(list, membership.organization);
      if (!stage) continue;
      out.push({
        organizationId: membership.organizationId,
        organizationName: membership.organization.name,
        stageNameAr: stage.nameAr,
        // The price on the clinic's own card is the same number the signup page shows, read from the same stage and
        // governed by the same switch: a clinic never reads a figure on its account that the site would not stand behind.
        priceText: plans.showPricesOnSite ? stagePriceText(stage, plans.trialDays) : null,
      });
    }
    return { stages: out };
  }

  /**
   * The sentence a clinic on the free level reads when it opens its reports: the level's own words from the panel, and —
   * while prices are published — the price of the package that opens them, read from the same stage the signup page sells.
   * The number in the refusal is therefore the number on the card, never a second figure written for this message.
   */
  async reportsUpgradeMessage(): Promise<string> {
    const base = await this.plans.reportsUpgradeMessage();
    const { stages, trialDays, showPricesOnSite } = await this.read();
    const stage = stageForPlan(stages, 'TIER_1');
    if (!showPricesOnSite || !stage) return base;
    return `${base} الباقة: ${stagePriceText(stage, trialDays)}.`;
  }

  /**
   * The stage a place sits on: the one the owner put it on, and otherwise the one its level maps to. A key that names a
   * stage the code no longer carries is ignored rather than printed, so a renamed or removed stage cannot leave a
   * clinic reading a package that does not exist.
   */
  private stageOf(
    stages: readonly PlanStage[],
    organization: { plan: 'FREE' | 'TIER_1' | 'TIER_2'; planStageKey?: string | null },
  ): PlanStage | null {
    const chosen = organization.planStageKey ? stages.find((stage) => stage.key === organization.planStageKey) : undefined;
    return chosen ?? stageForPlan(stages, organization.plan);
  }

  /**
   * Write the shipped rows once. Idempotent and cheap: only the rows that are missing are created, so opening the panel
   * never rewrites a value he set. A stage row keeps its own words; a feature row keeps its own placement.
   */
  private async ensure() {
    const [stageRows, featureRows] = await Promise.all([
      this.prisma.planStage.findMany({ select: { key: true } }),
      this.prisma.planFeature.findMany({ select: { key: true } }),
    ]);
    const haveStage = new Set(stageRows.map((row) => row.key));
    const haveFeature = new Set(featureRows.map((row) => row.key));
    const missingStages = STAGE_DEFAULTS.filter((stage) => !haveStage.has(stage.key));
    const missingFeatures = Object.entries(FEATURE_STAGE_DEFAULT).filter(([key]) => !haveFeature.has(key));
    if (!missingStages.length && !missingFeatures.length) return;
    await this.prisma.$transaction([
      ...missingStages.map((stage) =>
        this.prisma.planStage.create({
          data: {
            key: stage.key,
            nameAr: stage.nameAr,
            position: stage.position,
            monthlyPriceEgp: stage.monthlyPriceEgp,
            yearlyPriceEgp: stage.yearlyPriceEgp,
            plan: stage.plan,
            isTrial: stage.isTrial,
            isVisible: stage.isVisible,
          },
        }),
      ),
      ...missingFeatures.map(([key, stageKey], index) =>
        this.prisma.planFeature.create({
          data: {
            key,
            nameAr: FEATURE_COPY[key as keyof typeof FEATURE_COPY].labelAr,
            lineAr: FEATURE_LINE_AR[key as keyof typeof FEATURE_LINE_AR],
            stageKey,
            position: index,
          },
        }),
      ),
    ]);
  }

  /**
   * One save from «المراحل والميزات». Only what the panel sent is touched, every changed field becomes one audit row
   * with its before and after, and a price change without a written reason is refused: a monthly price is the one value
   * here that reaches a clinic as money.
   */
  async update(adminId: string, dto: UpdatePlanStagesDto) {
    const before = await this.readForAdmin();
    const reason = text(dto.reason);
    const changes: FieldChange[] = [];
    const stageWrites: Array<{ key: StageKey; data: Prisma.PlanStageUpdateInput }> = [];
    const featureWrites: Array<{ key: string; data: Prisma.PlanFeatureUpdateInput }> = [];

    if (dto.trialDays !== undefined) {
      const current = before.trialDays;
      const next = dto.trialDays;
      if (next !== null && next !== current) {
        changes.push({ entityType: 'PlanSettings', entityId: 'plans', field: 'trialDays', from: current, to: next });
      }
    }

    // The one switch: turning prices on or off for the whole site, written here because this tab owns the prices.
    if (dto.showPricesOnSite !== undefined && dto.showPricesOnSite !== before.showPricesOnSite) {
      changes.push({
        entityType: 'PlanSettings',
        entityId: 'plans',
        field: 'showPricesOnSite',
        from: before.showPricesOnSite,
        to: dto.showPricesOnSite,
      });
    }

    // The one-time fee and the pilot count are part of the same price list, so they are written from this tab too: the
    // owner should not have to remember which screen holds which number. They live on the platform's own row, beside the
    // trial length, because a clinic pays the same fee whichever package it takes.
    if (dto.setupFeeEgp !== undefined && dto.setupFeeEgp !== before.setupFeeEgp) {
      changes.push({
        entityType: 'PlanSettings',
        entityId: 'plans',
        field: 'setupFeeEgp',
        from: before.setupFeeEgp,
        to: dto.setupFeeEgp,
      });
    }
    if (dto.freePilotClinics !== undefined && dto.freePilotClinics !== before.freePilotClinics) {
      changes.push({
        entityType: 'PlanSettings',
        entityId: 'plans',
        field: 'freePilotClinics',
        from: before.freePilotClinics,
        to: dto.freePilotClinics,
      });
    }
    // «حدود الباقة المجانية»: the two caps that decide what a free clinic may have. Written from this tab because this is
    // where the free stage and the paid ones are set against each other.
    if (dto.freeBranchCap !== undefined && dto.freeBranchCap !== before.freeBranchCap) {
      changes.push({
        entityType: 'PlanSettings',
        entityId: 'plans',
        field: 'freeBranchCap',
        from: before.freeBranchCap,
        to: dto.freeBranchCap,
      });
    }
    if (dto.freeStaffCap !== undefined && dto.freeStaffCap !== before.freeStaffCap) {
      changes.push({
        entityType: 'PlanSettings',
        entityId: 'plans',
        field: 'freeStaffCap',
        from: before.freeStaffCap,
        to: dto.freeStaffCap,
      });
    }

    for (const incoming of dto.stages ?? []) {
      if (!isStageKey(incoming.key)) throw new BadRequestException('فيه مرحلة مش معروفة.');
      const current = before.stages.find((stage) => stage.key === incoming.key);
      if (!current) throw new BadRequestException('فيه مرحلة مش معروفة.');
      const data: Prisma.PlanStageUpdateInput = {};
      if (incoming.nameAr !== undefined) {
        const nameAr = text(incoming.nameAr) || STAGE_DEFAULTS.find((stage) => stage.key === incoming.key)!.nameAr;
        if (nameAr !== current.nameAr) {
          changes.push({ entityType: 'PlanStage', entityId: incoming.key, field: 'nameAr', from: current.nameAr, to: nameAr });
          data.nameAr = nameAr;
        }
      }
      if (incoming.monthlyPriceEgp !== undefined && incoming.monthlyPriceEgp !== current.monthlyPriceEgp) {
        changes.push({
          entityType: 'PlanStage',
          entityId: incoming.key,
          field: 'monthlyPriceEgp',
          from: current.monthlyPriceEgp,
          to: incoming.monthlyPriceEgp,
        });
        data.monthlyPriceEgp = incoming.monthlyPriceEgp;
      }
      if (incoming.yearlyPriceEgp !== undefined && incoming.yearlyPriceEgp !== current.yearlyPriceEgp) {
        changes.push({
          entityType: 'PlanStage',
          entityId: incoming.key,
          field: 'yearlyPriceEgp',
          from: current.yearlyPriceEgp,
          to: incoming.yearlyPriceEgp,
        });
        data.yearlyPriceEgp = incoming.yearlyPriceEgp;
      }
      if (incoming.isVisible !== undefined && incoming.isVisible !== current.isVisible) {
        changes.push({
          entityType: 'PlanStage',
          entityId: incoming.key,
          field: 'isVisible',
          from: current.isVisible,
          to: incoming.isVisible,
        });
        data.isVisible = incoming.isVisible;
      }
      if (incoming.isTrial !== undefined && incoming.isTrial !== current.isTrial) {
        changes.push({ entityType: 'PlanStage', entityId: incoming.key, field: 'isTrial', from: current.isTrial, to: incoming.isTrial });
        data.isTrial = incoming.isTrial;
      }
      if (incoming.position !== undefined && incoming.position !== current.position) {
        changes.push({
          entityType: 'PlanStage',
          entityId: incoming.key,
          field: 'position',
          from: current.position,
          to: incoming.position,
        });
        data.position = incoming.position;
      }
      if (Object.keys(data).length) stageWrites.push({ key: incoming.key, data });
    }

    for (const incoming of dto.features ?? []) {
      const current = before.features.find((feature) => feature.key === incoming.key);
      if (!current) throw new BadRequestException('فيه ميزة مش موجودة في القائمة.');
      const data: Prisma.PlanFeatureUpdateInput = {};
      if (incoming.stageKey !== undefined) {
        const stageKey = incoming.stageKey === null ? null : incoming.stageKey;
        if (stageKey !== null && !isStageKey(stageKey)) throw new BadRequestException('فيه مرحلة مش معروفة.');
        if (stageKey !== current.stageKey) {
          changes.push({
            entityType: 'PlanFeature',
            entityId: incoming.key,
            field: 'stageKey',
            from: current.stageKey,
            to: stageKey,
          });
          data.stageKey = stageKey;
        }
      }
      if (incoming.nameAr !== undefined) {
        const nameAr = text(incoming.nameAr) ?? current.nameAr;
        if (nameAr !== current.nameAr) {
          changes.push({ entityType: 'PlanFeature', entityId: incoming.key, field: 'nameAr', from: current.nameAr, to: nameAr });
          data.nameAr = nameAr;
        }
      }
      if (incoming.lineAr !== undefined) {
        const lineAr = text(incoming.lineAr) ?? current.lineAr;
        if (lineAr !== current.lineAr) {
          changes.push({ entityType: 'PlanFeature', entityId: incoming.key, field: 'lineAr', from: current.lineAr, to: lineAr });
          data.lineAr = lineAr;
        }
      }
      if (incoming.position !== undefined && incoming.position !== current.position) {
        changes.push({
          entityType: 'PlanFeature',
          entityId: incoming.key,
          field: 'position',
          from: current.position,
          to: incoming.position,
        });
        data.position = incoming.position;
      }
      if (Object.keys(data).length) featureWrites.push({ key: incoming.key, data });
    }

    // Every number that reaches a clinic as money needs a written reason: the monthly price, the yearly price, and the
    // one-time fee. The audit row carries the value before and after either way; the reason is what makes it readable
    // six months later.
    const priceMoved = changes.some(
      (change) => change.field === 'monthlyPriceEgp' || change.field === 'yearlyPriceEgp' || change.field === 'setupFeeEgp',
    );
    if (priceMoved && !reason) throw new BadRequestException('تغيير سعر أو رسوم لازم معاه سبب مكتوب، بيتسجل في سجل المراجعة.');

    // Moving a clinic between packages: the stage it is put on, and the level that stage carries so its reports keep
    // opening exactly as before. A stage with no level (it opens nothing new) leaves the clinic's level alone.
    const assignmentWrites: Array<{ organizationId: string; stage: PlanStage; from: string | null; planFrom: string }> = [];
    for (const incoming of dto.assignments ?? []) {
      const stage = before.stages.find((row) => row.key === incoming.stageKey);
      if (!stage) throw new BadRequestException('فيه مرحلة مش معروفة.');
      const clinic = before.clinics.find((row) => row.id === incoming.organizationId);
      if (!clinic) throw new BadRequestException('فيه عيادة مش موجودة.');
      if (clinic.stageKey === stage.key) continue;
      assignmentWrites.push({ organizationId: clinic.id, stage, from: clinic.stageKey, planFrom: clinic.plan });
    }

    const switchWrites = (dto.switches ?? []).filter((row) => isFeatureKey(row.key));
    for (const row of switchWrites) {
      if (!isFeatureKey(row.key)) throw new BadRequestException('فيه مفتاح مش معروف.');
    }

    if (
      !changes.length &&
      !switchWrites.length &&
      !assignmentWrites.length &&
      dto.trialDays === undefined &&
      dto.showPricesOnSite === undefined &&
      dto.setupFeeEgp === undefined &&
      dto.freePilotClinics === undefined &&
      dto.freeBranchCap === undefined &&
      dto.freeStaffCap === undefined
    ) {
      return { ...(await this.readForAdmin()), changed: 0 };
    }

    await this.prisma.$transaction(async (tx) => {
      if (
        dto.trialDays !== undefined ||
        dto.showPricesOnSite !== undefined ||
        dto.setupFeeEgp !== undefined ||
        dto.freePilotClinics !== undefined ||
        dto.freeBranchCap !== undefined ||
        dto.freeStaffCap !== undefined
      ) {
        const update: Prisma.PlanSettingsUpdateInput = { updatedBy: adminId };
        const create: Prisma.PlanSettingsCreateInput = { id: 'plans', updatedBy: adminId };
        if (dto.trialDays !== undefined) {
          update.trialDays = dto.trialDays;
          create.trialDays = dto.trialDays;
        }
        if (dto.showPricesOnSite !== undefined) {
          update.showPricesOnSite = dto.showPricesOnSite;
          create.showPricesOnSite = dto.showPricesOnSite;
        }
        if (dto.setupFeeEgp !== undefined) {
          update.setupFeeEgp = dto.setupFeeEgp;
          create.setupFeeEgp = dto.setupFeeEgp;
        }
        if (dto.freePilotClinics !== undefined) {
          update.freePilotClinics = dto.freePilotClinics;
          create.freePilotClinics = dto.freePilotClinics;
        }
        if (dto.freeBranchCap !== undefined) {
          update.freeBranchCap = dto.freeBranchCap;
          create.freeBranchCap = dto.freeBranchCap;
        }
        if (dto.freeStaffCap !== undefined) {
          update.freeStaffCap = dto.freeStaffCap;
          create.freeStaffCap = dto.freeStaffCap;
        }
        await tx.planSettings.upsert({ where: { id: 'plans' }, create, update });
      }
      for (const write of stageWrites) {
        await tx.planStage.update({ where: { key: write.key }, data: { ...write.data, updatedBy: adminId } });
      }
      for (const write of featureWrites) {
        await tx.planFeature.update({ where: { key: write.key }, data: { ...write.data, updatedBy: adminId } });
      }
      for (const write of assignmentWrites) {
        await tx.organization.update({
          where: { id: write.organizationId },
          data: { planStageKey: write.stage.key, ...(write.stage.plan ? { plan: write.stage.plan } : {}) },
        });
        await tx.auditLog.create({
          data: {
            actorType: AuditActorType.ADMIN,
            action: 'PLAN_STAGE_ASSIGNED',
            entityType: 'Organization',
            entityId: write.organizationId,
            reason,
            metadata: {
              platformAdminId: adminId,
              from: write.from,
              to: write.stage.key,
              planFrom: write.planFrom,
              planTo: write.stage.plan ?? write.planFrom,
            },
          },
        });
      }
      for (const change of changes) {
        await tx.auditLog.create({
          data: {
            actorType: AuditActorType.ADMIN,
            action:
              change.entityType === 'PlanStage'
                ? 'PLAN_STAGE_UPDATED'
                : change.entityType === 'PlanSettings'
                  ? 'PLAN_SETTINGS_UPDATED'
                  : 'PLAN_FEATURE_UPDATED',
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

    // A feature switch is its own write: it carries its own audit row and its own reason, and the public pages that
    // embed the switches have to be told their cached copy is stale.
    for (const row of switchWrites) {
      await this.features.set(adminId, row.key, row.isEnabled, reason);
    }
    if (changes.length || switchWrites.length) invalidatePublicCache();

    return { ...(await this.readForAdmin()), changed: changes.length + switchWrites.length + assignmentWrites.length };
  }
}
