import { describe, expect, it } from 'vitest';
import { timelineSteps } from '../../app/_lib/booking-timeline';

const history = [
  { kind: 'created', at: '2026-12-20T09:00:00.000Z' },
  { kind: 'confirmed', at: '2026-12-20T10:00:00.000Z' },
  { kind: 'completed', at: '2026-12-21T12:00:00.000Z' },
];

const states = (status: string, extra: Record<string, unknown> = {}) =>
  timelineSteps({ status, history, confirmedStartAt: '2026-12-21T11:00:00.000Z', ...extra }).map((s) => `${s.key}:${s.state}`);

describe('خط زمني لحالة الحجز', () => {
  it('a request that is still waiting: the first step done, the confirmation current', () => {
    const steps = timelineSteps({
      status: 'PENDING',
      history: [{ kind: 'created', at: '2026-12-20T09:00:00.000Z' }],
      preferredStartAt: '2026-12-21T11:00:00.000Z',
    });
    expect(steps.map((s) => `${s.key}:${s.state}`)).toEqual(['request:done', 'confirm:current', 'visit:todo', 'done:todo']);
  });

  it('a confirmed booking: the confirmation done and the appointment is what is next', () => {
    expect(states('CONFIRMED')).toEqual(['request:done', 'confirm:done', 'visit:current', 'done:todo']);
  });

  it('a finished visit: everything done', () => {
    expect(states('COMPLETED')).toEqual(['request:done', 'confirm:done', 'visit:done', 'done:done']);
  });

  it('a cancelled booking stops at the appointment step and keeps the clinic reason', () => {
    const steps = timelineSteps({
      status: 'CANCELLED',
      history,
      confirmedStartAt: '2026-12-21T11:00:00.000Z',
      cancellationReason: 'الطبيب في إجازة',
    });
    expect(steps.map((s) => `${s.key}:${s.state}`)).toEqual(['request:done', 'confirm:done', 'visit:stopped', 'done:todo']);
    expect(steps[2].detail).toContain('الطبيب في إجازة');
  });

  it('a patient who did not attend sees it as a stopped step, not as a normal appointment', () => {
    const steps = timelineSteps({ status: 'NO_SHOW', history, confirmedStartAt: '2026-12-21T11:00:00.000Z' });
    expect(steps.map((s) => `${s.key}:${s.state}`)).toEqual(['request:done', 'confirm:done', 'visit:stopped', 'done:todo']);
    expect(steps[2].detail).toContain('محضرش');
  });

  it('a refused request says so on the confirmation step', () => {
    const steps = timelineSteps({ status: 'REJECTED', history: [{ kind: 'created', at: '2026-12-20T09:00:00.000Z' }] });
    expect(steps[1].state).toBe('stopped');
    expect(steps[1].detail).toContain('رفضت');
  });

  it('never invents a time it was not given', () => {
    const steps = timelineSteps({ status: 'PENDING', history: null, confirmedStartAt: null, preferredStartAt: null });
    expect(steps.every((s) => s.detail === undefined || s.detail === 'مستني رد العيادة')).toBe(true);
  });
});
