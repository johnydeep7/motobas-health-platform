// How a place's type shapes its page on the phone, and how its prices, catalogue and offers read to a patient.
// The rules themselves live in the shared contracts package, so the phone and the site cannot word a place
// differently. What is left here is the name the screens already import.

export * from '../../../packages/contracts/src/facility';
export { blockLabel } from '../../../packages/contracts/src/facility';
export { formatClock as clock } from '../../../packages/contracts/src/facility';
export { cairoWeekday as cairoWeekdayToday } from './cairo';
