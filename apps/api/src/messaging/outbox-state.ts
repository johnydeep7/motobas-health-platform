/**
 * Marks a notification the outbox gave up on because there is no channel that could deliver it at all
 * (MESSAGING_PROVIDER = none, or console in production). Kept apart from real delivery errors so the operations
 * panel can say "nothing can be sent yet" instead of reporting a failure that will never clear on its own.
 */
export const NO_CHANNEL = 'NO_CHANNEL';

/** How many times the dispatcher tries a message before it stops and leaves the row for a human to look at. */
export const MAX_ATTEMPTS = 6;
