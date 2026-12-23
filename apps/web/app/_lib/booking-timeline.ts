/**
 * خط زمني لحالة الحجز: المريض يشوف فين حجزه دلوقتي بدل كلمة حالة واحدة.
 *
 * كل خطوة بتتقرأ من بيانات موجودة أصلاً (حالة الحجز، الميعاد المؤكد، وسجل الحجز) — مفيش خطوة مخترعة، ومفيش حاجة
 * بتتقال للمريض مش متسجلة. الحجز الملغي أو اللي صاحبه محضرش بيتعرض كخطوة أخيرة واضحة، مش كخط مقطوع.
 */

export type TimelineState = 'done' | 'current' | 'todo' | 'stopped';

export type TimelineStep = {
  key: 'request' | 'confirm' | 'visit' | 'done';
  label: string;
  /** A line under the label: the time, the clinic's answer, or why the line stopped. */
  detail?: string;
  state: TimelineState;
};

export type TimelineBooking = {
  status: string;
  confirmedStartAt?: string | null;
  preferredStartAt?: string | null;
  cancellationReason?: string | null;
  /** The booking's own record of what happened, oldest first. */
  history?: Array<{ kind: string; at: string }> | null;
};

const formatWhen = (iso?: string | null) => {
  if (!iso) return undefined;
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return undefined;
  return new Intl.DateTimeFormat('ar-EG', {
    timeZone: 'Africa/Cairo',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: 'numeric',
    minute: '2-digit',
  }).format(when);
};

/** The first moment the record says a given thing happened, if it says it at all. */
const firstOf = (booking: TimelineBooking, kind: string) => (booking.history ?? []).find((row) => row.kind === kind)?.at;

/**
 * The four steps a booking goes through, with the state of each one. A booking that was cancelled, refused or
 * never attended keeps the steps it really reached and marks the last one as stopped, so the patient sees exactly
 * where it ended rather than a line that silently stops.
 */
export function timelineSteps(booking: TimelineBooking): TimelineStep[] {
  const status = booking.status;
  const created = firstOf(booking, 'created');
  const confirmed = firstOf(booking, 'confirmed');
  const completed = firstOf(booking, 'completed');
  const stopped = status === 'CANCELLED' || status === 'REJECTED' || status === 'EXPIRED' || status === 'NO_SHOW';

  // A booking that was confirmed and cancelled afterwards really did pass the confirmation step: the record says so.
  const reachedConfirm = ['CONFIRMED', 'CHECKED_IN', 'COMPLETED', 'NO_SHOW'].includes(status) || Boolean(confirmed);
  const reachedVisit = ['CONFIRMED', 'CHECKED_IN'].includes(status) || status === 'NO_SHOW';
  const finished = status === 'COMPLETED';

  const steps: TimelineStep[] = [
    {
      key: 'request',
      label: 'طلب الحجز',
      detail: formatWhen(created),
      state: 'done',
    },
    {
      key: 'confirm',
      label: reachedConfirm ? 'العيادة أكدت الميعاد' : 'تأكيد العيادة',
      detail: reachedConfirm
        ? formatWhen(confirmed)
        : status === 'REJECTED'
          ? 'العيادة رفضت الطلب'
          : status === 'EXPIRED'
            ? 'انتهت صلاحية الطلب قبل التأكيد'
            : 'مستني رد العيادة',
      state: reachedConfirm ? 'done' : stopped ? 'stopped' : 'current',
    },
    {
      key: 'visit',
      label: 'ميعادك',
      detail:
        status === 'NO_SHOW'
          ? 'العيادة سجلت إنك محضرش'
          : status === 'CANCELLED'
            ? 'الحجز اتلغى'
            : formatWhen(booking.confirmedStartAt ?? booking.preferredStartAt),
      state:
        status === 'NO_SHOW' || status === 'CANCELLED'
          ? 'stopped'
          : finished
            ? 'done'
            : reachedVisit
              ? status === 'CHECKED_IN'
                ? 'done'
                : 'current'
              : 'todo',
    },
    {
      key: 'done',
      label: 'الزيارة',
      detail: finished ? formatWhen(completed) : status === 'CHECKED_IN' ? 'إنت في العيادة دلوقتي' : undefined,
      state: finished ? 'done' : status === 'CHECKED_IN' ? 'current' : 'todo',
    },
  ];

  // A reason the clinic gave is the one thing a cancelled booking owes the patient.
  if (status === 'CANCELLED' && booking.cancellationReason) {
    const visit = steps.find((step) => step.key === 'visit');
    if (visit) visit.detail = `الحجز اتلغى · السبب: ${booking.cancellationReason}`;
  }
  return steps;
}
