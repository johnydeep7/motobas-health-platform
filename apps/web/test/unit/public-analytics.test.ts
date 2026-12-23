import { describe, expect, it } from 'vitest';
import { isPublicPath } from '../../app/_components/PublicAnalytics';

describe('isPublicPath', () => {
  it('counts the public pages', () => {
    for (const path of ['/', '/search', '/search/', '/directory', '/directory/place', '/trust', '/privacy']) {
      expect(isPublicPath(path)).toBe(true);
    }
  });

  it('never counts a page that shows patient or staff data', () => {
    for (const path of [
      '/book',
      '/manage-booking',
      '/staff',
      '/staff/team',
      '/admin',
      '/admin/manage',
      '/clinic',
      '/provider',
      '/register-clinic',
    ]) {
      expect(isPublicPath(path)).toBe(false);
    }
  });

  it('does not treat a path that merely starts with a public word as public', () => {
    expect(isPublicPath('/searches')).toBe(false);
    expect(isPublicPath('/directory-admin')).toBe(false);
  });
});
