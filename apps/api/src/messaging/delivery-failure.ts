/**
 * The one way a channel says "this person cannot be reached", so callers do not have to know the channel.
 *
 * A message that fails because the patient never linked the channel is not a transient failure: retrying it costs
 * retries and tells nobody anything, and the person needs a different instruction (link this channel) than they get for
 * a network error. Each channel implementation throws a subclass of this class, and callers handle this class.
 *
 * It lives in its own module because a channel implementation extends it while the provider imports that
 * implementation (for its dependency-injection type): importing the provider back from the channel would be a cycle.
 * `MessagingProvider` re-exports this class, so a caller imports it from the provider it already uses.
 */
export class RecipientNotReachableError extends Error {
  /** `provider` names the channel that refused, for the operator reading the log: 'telegram', 'webhook', and so on. */
  constructor(
    readonly provider: string,
    message: string,
  ) {
    super(message);
    this.name = 'RecipientNotReachableError';
  }
}
