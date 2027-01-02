import { describe, expect, it } from 'vitest';
import {
  LAB_ORDER_MOVES,
  LAB_QUEUES,
  LAB_SAMPLE_AR,
  canMoveLabOrder,
  labOrderIsOpen,
  labOrderReference,
  labOrderStatusLabel,
  sampleLabel,
  turnaroundLabel,
} from '@motobas/contracts';

/**
 * «المعمل»: the rules a lab's request moves by. They are tested here rather than in the API because the same list is
 * what the screen draws its buttons from and what the API refuses on — a test of one copy proves nothing about the
 * other, and there is only one copy.
 */
describe('laboratory request rules', () => {
  it('moves a request forward one step at a time', () => {
    expect(canMoveLabOrder('REQUESTED', 'IN_PROGRESS')).toBe(true);
    expect(canMoveLabOrder('IN_PROGRESS', 'READY')).toBe(true);
    expect(canMoveLabOrder('READY', 'DELIVERED')).toBe(true);
  });

  it('never walks a request backwards', () => {
    expect(canMoveLabOrder('IN_PROGRESS', 'REQUESTED')).toBe(false);
    expect(canMoveLabOrder('READY', 'IN_PROGRESS')).toBe(false);
    expect(canMoveLabOrder('DELIVERED', 'READY')).toBe(false);
  });

  it('does not skip a step', () => {
    expect(canMoveLabOrder('REQUESTED', 'READY')).toBe(false);
    expect(canMoveLabOrder('REQUESTED', 'DELIVERED')).toBe(false);
  });

  it('lets a request be cancelled from any of the three open states, and not after it is delivered', () => {
    expect(canMoveLabOrder('REQUESTED', 'CANCELLED')).toBe(true);
    expect(canMoveLabOrder('IN_PROGRESS', 'CANCELLED')).toBe(true);
    expect(canMoveLabOrder('READY', 'CANCELLED')).toBe(true);
    expect(canMoveLabOrder('DELIVERED', 'CANCELLED')).toBe(false);
    expect(canMoveLabOrder('CANCELLED', 'IN_PROGRESS')).toBe(false);
  });

  it('treats a state it does not know as one it cannot move', () => {
    expect(canMoveLabOrder(undefined, 'IN_PROGRESS')).toBe(false);
    expect(canMoveLabOrder('REQUESTED', undefined)).toBe(false);
    expect(canMoveLabOrder('SOMETHING', 'READY')).toBe(false);
    expect(Object.keys(LAB_ORDER_MOVES)).toHaveLength(5);
  });

  it('says how long a result takes in the words a person uses', () => {
    expect(turnaroundLabel(null)).toBe('مدة النتيجة مش مسجّلة');
    expect(turnaroundLabel(0)).toBe('مدة النتيجة مش مسجّلة');
    expect(turnaroundLabel(1)).toBe('خلال ساعة');
    expect(turnaroundLabel(3)).toBe('خلال ٣ ساعات');
    expect(turnaroundLabel(24)).toBe('خلال يوم');
    expect(turnaroundLabel(48)).toBe('خلال يومين');
    expect(turnaroundLabel(72)).toBe('خلال ٣ أيام');
    // Anything past a day is said in days, rounded up: a lab does not promise «٣٦ ساعة».
    expect(turnaroundLabel(36)).toBe('خلال يومين');
  });

  it('names a sample, and says the lab will say when nobody recorded one', () => {
    expect(sampleLabel('BLOOD')).toBe('دم');
    expect(sampleLabel('URINE')).toBe('بول');
    expect(sampleLabel(null)).toBe('المعمل هيقولك نوع العينة');
    expect(sampleLabel('SOMETHING')).toBe('المعمل هيقولك نوع العينة');
    expect(Object.keys(LAB_SAMPLE_AR)).toContain('SWAB');
  });

  it('gives every request a reference a person can read over the phone', () => {
    const reference = labOrderReference('3f2a1b4c-0000-4000-8000-000000000000');
    expect(reference).toBe('LAB-3F2A1B4C');
    expect(reference).toMatch(/^LAB-[0-9A-F]{8}$/);
  });

  it('counts only the three open states as the lab’s work', () => {
    expect(labOrderIsOpen('REQUESTED')).toBe(true);
    expect(labOrderIsOpen('IN_PROGRESS')).toBe(true);
    expect(labOrderIsOpen('READY')).toBe(true);
    expect(labOrderIsOpen('DELIVERED')).toBe(false);
    expect(labOrderIsOpen('CANCELLED')).toBe(false);
    expect(LAB_QUEUES.map((q) => q.key)).toEqual(['REQUESTED', 'IN_PROGRESS', 'READY']);
  });

  it('has a word for every state, and a plain one for a state it does not know', () => {
    expect(labOrderStatusLabel('REQUESTED')).toBe('طلب جديد');
    expect(labOrderStatusLabel('READY')).toBe('جاهز للتسليم');
    expect(labOrderStatusLabel('DELIVERED')).toBe('اتسلّم');
    expect(labOrderStatusLabel(null)).toBe('طلب تحليل');
  });
});
