/**
 * The statuses the public directory publishes. `/directory/listings` lists exactly these two, so
 * anything else is off the site: a place still in review, or one the owner hid. The panel's count
 * and its show/hide switch both read this, so the number it prints is the number the site shows.
 */
export const PUBLISHED_LISTING_STATUSES = ['VERIFIED', 'UNVERIFIED'] as const;

export function isListingPublished(status: string): boolean {
  return (PUBLISHED_LISTING_STATUSES as readonly string[]).includes(status);
}
