'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { SITE_SETTINGS_TAG } from '../_lib/site-settings-tag';

/**
 * A write from the panel has landed: forget the public copies of the site's settings now.
 *
 * Without this, the four reads that carry the colours, the homepage copy, the contact details and the nav sit in the
 * Next data cache for a minute, so the owner changes his accent, looks at the site, sees the old one and reports a bug.
 * The tag drops those reads; the paths drop the pages that read the places straight from the API (the directory and the
 * search results), which carry no tag of their own.
 */
export async function revalidateSiteSettings(): Promise<void> {
  // `expire: 0` and not the default: the next request must block for the new settings instead of being served the
  // stale copy while a refresh runs in the background. He is looking at the page right after pressing save.
  revalidateTag(SITE_SETTINGS_TAG, { expire: 0 });
  for (const path of ['/', '/directory', '/search', '/contact']) revalidatePath(path);
}
