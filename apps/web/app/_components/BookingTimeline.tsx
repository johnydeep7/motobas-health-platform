'use client';

import { timelineSteps, type TimelineBooking } from '../_lib/booking-timeline';

/**
 * The booking's line: four short steps instead of one word. The patient sees what already happened, where the
 * booking stands now, and — when it was cancelled or missed — exactly where it stopped and why.
 */
export default function BookingTimeline({ booking }: { booking: TimelineBooking }) {
  const steps = timelineSteps(booking);
  return (
    <div className="booking-timeline" data-booking-timeline>
      <h3>حالة الحجز خطوة بخطوة</h3>
      <ol>
        {steps.map((step) => (
          <li key={step.key} data-step={step.key} data-step-state={step.state} className={`timeline-${step.state}`}>
            <span className="timeline-dot" aria-hidden="true" />
            <div>
              <strong>{step.label}</strong>
              {step.detail && <span className="timeline-detail">{step.detail}</span>}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
