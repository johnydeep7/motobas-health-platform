import { describe, expect, it } from 'vitest';
import { mockFetch } from '../helpers/fetch';
import { getSiteAppearance } from '../../app/_lib/site-appearance';
import { SITE_SETTINGS_TAG } from '../../app/_lib/site-settings-tag';

/**
 * The settings reads carry the tag the panel drops when it saves.
 *
 * Without the tag the four reads sit in the Next data cache for a minute and the owner sees the old colour after
 * pressing save. The tag is what makes the panel's revalidation reach them, so it is pinned here.
 */
describe('the settings reads', () => {
  it('asks for the appearance under the tag the panel drops', async () => {
    const { calls } = mockFetch(() => ({ body: { brandColor: '#0F6B66' } }));
    await getSiteAppearance();
    const init = calls[0]?.init as { next?: { tags?: string[] } } | undefined;
    expect(init?.next?.tags).toContain(SITE_SETTINGS_TAG);
  });
});
