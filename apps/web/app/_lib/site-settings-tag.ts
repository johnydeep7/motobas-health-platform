/**
 * The tag on every public read of the site's own settings: the colours, the homepage copy, the contact details, the nav.
 *
 * Those reads were cached for a minute in the Next data cache, so a change the owner made in the panel took up to a
 * minute to reach the page he was looking at, and he read that as the panel not saving. The tag is what the panel drops
 * the moment a write lands (see app/_actions/revalidate-site.ts), so the next visitor renders with the new settings
 * while the reads are still cached for everybody in between.
 */
export const SITE_SETTINGS_TAG = 'site-settings';
