import { describe, expect, it } from 'vitest';
import nextConfig from '../../next.config';

/**
 * What the browser is allowed to keep of the build's own files.
 *
 * The chunk file names in this build do not change when their bytes do, and Next serves them as `immutable` for a
 * year by default: a visitor who had the site open before a deploy kept the old JavaScript, and the page looked
 * current while the code behind it was yesterday's. The build's files are revalidated instead, which costs a 304 when
 * nothing changed, and nothing else on the site is touched.
 */
type Rule = { source: string; headers: Array<{ key: string; value: string }> };

async function rules(): Promise<Rule[]> {
  return (await nextConfig.headers?.()) as Rule[];
}

describe('the cache headers on the build output', () => {
  it('revalidates the build files instead of letting the browser keep them for a year', async () => {
    const rule = (await rules()).find((r) => r.source === '/_next/static/:path*');
    expect(rule).toBeDefined();
    const header = rule?.headers.find((h) => h.key.toLowerCase() === 'cache-control');
    expect(header?.value).toBe('public, max-age=0, must-revalidate');
    // Not immutable: an immutable response is never revalidated, which is the bug this replaces.
    expect(header?.value).not.toContain('immutable');
  });

  it('leaves everything else on the site as it was', async () => {
    const all = (await rules()).filter((r) => r.source === '/:path*');
    expect(all.length).toBe(1);
    expect(all[0].headers.some((h) => h.key.toLowerCase() === 'cache-control')).toBe(false);
  });
});
