/**
 * «حدود الباقة»: how many branches and how many team accounts a clinic may have.
 *
 * The free stage carries a cap on each: one branch, and the owner plus two staff. The paid stages carry none. The cap
 * refuses a NEW branch or a NEW membership; it never removes one that already exists. A clinic that was over the cap
 * before the cap existed keeps every branch and every person it has — it is grandfathered, it can drop below the line
 * and it can churn within its count, but it cannot grow past it. That is the difference between a limit and a
 * regression, and it is why every check here answers three things rather than one: whether the new row may be created,
 * what the cap is, and whether the clinic is above it.
 *
 * When the clinic's stage cannot be read — an organisation row with no stage and no plan — the answer is `allowed`.
 * The same rule the feature gates follow: an unreadable stage must never take something away from a clinic that may
 * have paid for it.
 */
export const FREE_STAGE = 'START';

/** The stage a clinic sits on, and the counts it already holds. */
export type ClinicLimitSubject = {
  /** The stage key the clinic sits on, or null when it cannot be read. */
  stage: string | null;
  /** How many branches it has now. */
  branches: number;
  /** How many memberships it has now, the owner included. */
  members: number;
};

/** The caps as the panel has them, with the shipped defaults already applied. */
export type ClinicLimitCaps = {
  freeBranchCap: number;
  freeStaffCap: number;
};

export type ClinicLimitKind = 'branch' | 'staff';

export type ClinicLimitCheck = {
  /** Whether one more may be created. */
  allowed: boolean;
  /** The cap that applied, or null when the clinic is on a paid stage and no cap applies. */
  cap: number | null;
  /** How many it holds now. */
  count: number;
  /** True when it already holds more than the cap: it keeps what it has and cannot add more. */
  grandfathered: boolean;
  messageAr: string | null;
};

const branchMessage = (cap: number): string =>
  `الباقة المجانية فيها ${cap} ${cap === 1 ? 'فرع' : 'فروع'} بس. عشان تفتح فرع تاني، ارفع الباقة للمستوى الأول.`;

const staffMessage = (cap: number): string =>
  `الباقة المجانية فيها ${cap} ${cap === 1 ? 'حساب' : 'حسابات'} بس، وصاحب العيادة واحد منهم. عشان تضيف حد تاني، ارفع الباقة للمستوى الأول.`;

/**
 * One check, used by every path that creates a branch or a membership, so the rule cannot differ between the panel, the
 * signup form and the clinic's own screen.
 */
export function checkClinicLimit(kind: ClinicLimitKind, subject: ClinicLimitSubject, caps: ClinicLimitCaps): ClinicLimitCheck {
  const cap = kind === 'branch' ? caps.freeBranchCap : caps.freeStaffCap;
  const count = kind === 'branch' ? subject.branches : subject.members;
  const messageAr = kind === 'branch' ? branchMessage(cap) : staffMessage(cap);

  if (subject.stage === null || subject.stage !== FREE_STAGE) {
    return { allowed: true, cap: null, count, grandfathered: false, messageAr: null };
  }

  const grandfathered = count > cap;
  const allowed = count < cap;
  return { allowed, cap, count, grandfathered, messageAr: allowed ? null : messageAr };
}

export const checkBranchLimit = (subject: ClinicLimitSubject, caps: ClinicLimitCaps): ClinicLimitCheck =>
  checkClinicLimit('branch', subject, caps);

export const checkStaffLimit = (subject: ClinicLimitSubject, caps: ClinicLimitCaps): ClinicLimitCheck =>
  checkClinicLimit('staff', subject, caps);

/**
 * «سقف الحجوزات في الباقة المجانية»: a free clinic takes a number of bookings a month, and may cross it by a margin the
 * owner sets before the cap acts. On a paid stage no cap applies at all.
 *
 * Two answers, because the owner decides what happens at the cap: `STOP` refuses a new booking, `WARN` lets it through.
 * Either way the clinic keeps every booking it already has, and the answer says how many it has used so a screen can
 * say «وصلت للسقف» before a patient is told no.
 */
export type BookingCapCaps = {
  freeBookingsPerMonth: number;
  freeBookingsOveragePercent: number;
  freeBookingCapAction: 'STOP' | 'WARN';
};

export type BookingCapStatus = {
  applies: boolean;
  used: number;
  cap: number;
  /** The cap plus the margin: the number a booking is refused at when the action is STOP. */
  limit: number;
  action: 'STOP' | 'WARN';
  /** True once the clinic has used its cap (inside the margin): the screen warns, the booking still goes through. */
  overCap: boolean;
  /** True once it has used the margin too: a STOP clinic refuses the next booking here. */
  overLimit: boolean;
};

export function bookingCapStatus(stage: string | null, used: number, caps: BookingCapCaps): BookingCapStatus {
  const cap = Math.max(0, Math.floor(caps.freeBookingsPerMonth));
  const pct = Math.max(0, Math.min(100, Math.floor(caps.freeBookingsOveragePercent)));
  const limit = cap + Math.floor((cap * pct) / 100);
  const applies = stage === FREE_STAGE;
  return {
    applies,
    used,
    cap,
    limit,
    action: caps.freeBookingCapAction,
    overCap: applies && used >= cap,
    overLimit: applies && used >= limit,
  };
}

/** Whether one more booking may be created, and what to tell the patient when it may not. */
export function checkBookingCap(status: BookingCapStatus): { allowed: boolean; messageAr: string | null } {
  if (!status.applies) return { allowed: true, messageAr: null };
  if (status.action === 'WARN') return { allowed: true, messageAr: null };
  if (!status.overLimit) return { allowed: true, messageAr: null };
  return { allowed: false, messageAr: 'العيادة مش بتستقبل حجوزات أونلاين دلوقتي، كلمها.' };
}
