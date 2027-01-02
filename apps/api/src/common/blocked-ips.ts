import { normalizeAddress } from './client-ip';

/**
 * The addresses the service refuses outright.
 *
 * `BLOCKED_IPS` is a comma-separated list of addresses, read once at startup. Empty (or unset) means nothing is
 * refused, which is the default: no deployment blocks anyone unless somebody types an address into it on purpose.
 * It exists for the case where one automated visitor keeps walking the public pages — the counters say it is not a
 * patient and not a crawler anyone invited — and the honest first move is to stop it for an hour and watch the
 * database, not to change the site.
 *
 * Addresses are compared exactly, after the same normalisation the rate limiter uses, so `203.0.113.9` does not
 * accidentally match `203.0.113.90`.
 */
export function blockedAddresses(raw: string | undefined = process.env.BLOCKED_IPS): string[] {
  if (!raw) return [];
  const list: string[] = [];
  for (const part of raw.split(',')) {
    const address = normalizeAddress(part);
    if (address && !list.includes(address)) list.push(address);
  }
  return list;
}

/** Whether this caller's address is on the list. An empty list refuses nobody. */
export function isBlockedAddress(address: string | undefined, blocked: string[] = blockedAddresses()): boolean {
  if (!blocked.length) return false;
  const candidate = normalizeAddress(address);
  return candidate ? blocked.includes(candidate) : false;
}
