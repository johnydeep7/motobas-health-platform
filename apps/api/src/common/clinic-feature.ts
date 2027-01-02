/**
 * «ميزة الباقة»: whether a feature is open for one clinic.
 *
 * Two things decide it, and both must hold. The platform switch is the emergency stop: off means off for everyone,
 * paying or not. The clinic's stage is the sale: a feature sold in «مشترك ميعاد» opens for a clinic on that stage or
 * above, and stays shut for one on «بداية ميعاد». A feature that is not sold per clinic (the directory's map, the
 * specialty browse, the ad slots) is not in this list at all: its switch alone decides, exactly as before.
 *
 * When the clinic's stage cannot be read — a booking with no branch, a doctor page with no clinic behind it, an
 * organisation row that is gone — the answer is `true`. An unreadable stage must never take a feature away from a
 * clinic that may have paid for it, so the failure leans towards keeping what the clinic had.
 */
import type { PrismaService } from '../prisma/prisma.service';

/** The stages, in climbing order, as the code ships them. The panel may rename them but not renumber them away. */
const STAGE_POSITION: Record<string, number> = { START: 1, SUBSCRIBER: 2, SUPPORT: 3, YOURS: 4 };

/** The level each stage carries when the clinic has no stage of its own yet. */
const STAGE_OF_PLAN: Record<string, string> = { FREE: 'START', TIER_1: 'SUBSCRIBER', TIER_2: 'SUPPORT' };

/**
 * The features that are sold as part of a package: each one, and the stage it opens at in the code. A row in
 * `plan_features` overrides the stage, which is how the panel moves a feature between packages without a release.
 * A feature that is not here is a platform feature and its switch alone decides.
 */
export const SOLD_FEATURE_STAGE: Record<string, string> = {
  BOOKING_WHATSAPP_CODE: 'START',
  // «ميعاد أساسي» (٢٤٩): التقارير وسجل الزيارات والملف الطبي وحساب المريض والروشتة وتذكير المتابعة.
  HOURLY_REPORTS: 'SUBSCRIBER',
  VISIT_LOG: 'SUBSCRIBER',
  PATIENT_ACCOUNT: 'SUBSCRIBER',
  PATIENT_MEDICAL_RECORD: 'SUBSCRIBER',
  VISIT_BIRTH_FACTS: 'SUBSCRIBER',
  VISIT_DIAGNOSIS_TAG: 'SUBSCRIBER',
  PRESCRIPTIONS: 'SUBSCRIBER',
  VISIT_FOLLOW_UP: 'SUBSCRIBER',
  // «ميعاد نمو» (٤٤٩): المرفقات ونماذج التخصصات وفيديو الطبيب.
  DOCTOR_VIDEOS: 'YOURS',
  VISIT_ATTACHMENTS: 'YOURS',
  SPECIALTY_VISIT_FORMS: 'YOURS',
  // «ميعاد كامل» (٦٩٩): مخفي، ومراجعة تعديلات المنشآت لسه عليها.
  FACILITY_REVIEW: 'SUBSCRIBER',
  // أدوات المكان نفسه، أول مرحلة: مفيش مكان شغال دلوقتي بيتقفل.
  LAB_QUEUES: 'START',
  DIRECT_WHATSAPP: 'START',
  PLACE_OFFERS: 'START',
};

export const isSoldFeature = (key: string): boolean => Object.hasOwn(SOLD_FEATURE_STAGE, key);

/** The stage a clinic sits on: the one the owner gave it, and otherwise the one its level maps to. */
function clinicStage(organization: { plan: string; planStageKey?: string | null }): string | null {
  if (organization.planStageKey && STAGE_POSITION[organization.planStageKey]) return organization.planStageKey;
  return STAGE_OF_PLAN[organization.plan] ?? null;
}

/**
 * The answer the API uses. `true` when the feature is not sold per clinic, when the platform switch is on and the
 * clinic's stage reaches the feature's stage, and also when the clinic cannot be read at all.
 */
export async function clinicFeatureOpen(prisma: PrismaService, organizationId: string | null | undefined, key: string): Promise<boolean> {
  if (!isSoldFeature(key)) return true;
  if (!organizationId) return true;
  const organization = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { plan: true, planStageKey: true },
  });
  if (!organization) return true;
  const stage = clinicStage(organization);
  if (!stage) return true;
  const row = await prisma.planFeature.findUnique({ where: { key }, select: { stageKey: true } });
  const opensAt = (row?.stageKey ?? SOLD_FEATURE_STAGE[key]) as string;
  const opensAtPosition = STAGE_POSITION[opensAt];
  // A feature placed on a stage the code does not carry is treated as unplaced: it opens everywhere rather than
  // disappearing from a paying clinic's screen.
  if (!opensAtPosition) return true;
  return STAGE_POSITION[stage] >= opensAtPosition;
}
