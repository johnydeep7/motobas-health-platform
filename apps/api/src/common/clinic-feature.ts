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
  HOURLY_REPORTS: 'SUBSCRIBER',
  VISIT_LOG: 'SUBSCRIBER',
  FACILITY_REVIEW: 'SUBSCRIBER',
  PATIENT_ACCOUNT: 'SUPPORT',
  VISIT_BIRTH_FACTS: 'SUPPORT',
  VISIT_DIAGNOSIS_TAG: 'SUPPORT',
  DOCTOR_VIDEOS: 'YOURS',
  PRESCRIPTIONS: 'YOURS',
  PHARMACY_ORDERS: 'START',
  // الأربعة دول بيتبيعوا جوه «ميعاد نمو»: الملف الطبي وتذكير المتابعة والمرفقات ونماذج التخصصات. المفتاح العام
  // (feature_switches) بيفصل الأول، وبعده الباقة، فعيادة على «بداية ميعاد» أو «ميعاد أساسي» مش بتفتحهم.
  PATIENT_MEDICAL_RECORD: 'SUPPORT',
  VISIT_FOLLOW_UP: 'SUPPORT',
  VISIT_ATTACHMENTS: 'SUPPORT',
  SPECIALTY_VISIT_FORMS: 'SUPPORT',
  // دول أدوات المكان نفسه، وبيبدأوا من أول مرحلة عشان مفيش عيادة تخسر حاجة شغالة عندها دلوقتي، وبرضه لهم مرحلة
  // يقدر يتحركوا منها بعدين من غير كود.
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
