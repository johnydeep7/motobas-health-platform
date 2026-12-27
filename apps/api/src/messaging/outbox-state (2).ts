/**
 * Marks a notification the outbox gave up on because there is no channel that could deliver it at all
 * (MESSAGING_PROVIDER = none, or console in production). Kept apart from real delivery errors so the operations
 * panel can say "nothing can be sent yet" instead of reporting a failure that will never clear on its own.
 */
export const NO_CHANNEL = 'NO_CHANNEL';

/**
 * Marks a patient message that is waiting for the WhatsApp switch («مشتبك»): it was never sent and never written off.
 *
 * The owner has not opened a WhatsApp number yet, so the honest place for these messages is the queue, where he can see
 * how many there are — and what they would cost — before he decides. The row keeps its place, and turning
 * `WHATSAPP_ENABLED` on releases the recent ones instead of leaving them behind.
 */
export const WHATSAPP_HELD = 'WHATSAPP_HELD';

/** A held row that waited too long to be worth sending any more: a reminder for an appointment that has already passed. */
export const WHATSAPP_HELD_STALE = 'WHATSAPP_HELD_STALE';

/** How far ahead a held row is parked, so the dispatcher does not pick it up on every pass while the switch is off. */
export const HOLD_FORWARD_MS = 30 * 24 * 3_600_000;

/** On release, only rows younger than this go out: older ones are closed, because their appointment is already gone. */
export const RELEASE_MAX_AGE_MS = 24 * 3_600_000;

/** How many times the dispatcher tries a message before it stops and leaves the row for a human to look at. */
export const MAX_ATTEMPTS = 6;

/** True when this row is waiting for the WhatsApp switch rather than for a retry. */
export const isHeld = (reason: string | null | undefined): boolean => reason === WHATSAPP_HELD;
