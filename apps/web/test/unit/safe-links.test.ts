import { describe, expect, it } from 'vitest';
import { clinicPath, mapLink } from '../../app/_lib/safe-links';

// The three js/xss-through-dom alerts CodeQL raised were raw template strings in the facility panels: a branch
// id going into an href, and two typed coordinates going into a map link. These are the cases that have to hold
// after the fix.

describe('clinicPath', () => {
  it('keeps an ordinary branch id exactly as it is', () => {
    expect(clinicPath('clx7f2q9b0000abcd1234efgh')).toBe('/clinic/clx7f2q9b0000abcd1234efgh');
    expect(clinicPath('branch_1-2')).toBe('/clinic/branch_1-2');
  });

  it('reduces anything else to the characters an id is made of', () => {
    expect(clinicPath('javascript:alert(1)')).toBe('/clinic/javascriptalert1');
    expect(clinicPath('../../admin')).toBe('/clinic/admin');
    expect(clinicPath('a/b?x=1#y')).toBe('/clinic/abx1y');
    expect(clinicPath('<script>')).toBe('/clinic/script');
    expect(clinicPath('')).toBe('/clinic/');
  });

  it('never hands back a link that can leave the clinic path', () => {
    for (const value of ['javascript:alert(1)', '//evil.example', '/\\evil', 'a:b', 'x?y', 'x#y', '" onmouseover="alert(1)']) {
      const path = clinicPath(value);
      expect(path.startsWith('/clinic/')).toBe(true);
      expect(path.slice('/clinic/'.length)).not.toMatch(/[:/?#\\<>"']/);
    }
  });
});

describe('mapLink', () => {
  it('builds the map link from two real coordinates', () => {
    expect(mapLink('31.4245', '30.8765')).toBe('https://www.openstreetmap.org/?mlat=31.4245&mlon=30.8765#map=17/31.4245/30.8765');
    expect(mapLink(' 31.4245 ', ' 30.8765 ')).toBe('https://www.openstreetmap.org/?mlat=31.4245&mlon=30.8765#map=17/31.4245/30.8765');
    expect(mapLink('-31.5', '-30.25')).toBe('https://www.openstreetmap.org/?mlat=-31.5&mlon=-30.25#map=17/-31.5/-30.25');
  });

  it('refuses text, empty fields and coordinates that are not on the map', () => {
    const refused: Array<[string, string]> = [
      ['', ''],
      ['', '30.8765'],
      ['31.4245', ''],
      ['abc', '30.8765'],
      ['31.4245', 'abc'],
      ['javascript:alert(1)', '30.8765'],
      ['31.4245', 'javascript:alert(1)'],
      ['31.4245"><script>', '30.8765'],
      ['91', '30.8765'],
      ['-91', '30.8765'],
      ['31.4245', '181'],
      ['31.4245', '-181'],
      ['NaN', '30.8765'],
      ['Infinity', '30.8765'],
    ];
    for (const [lat, lng] of refused) expect(mapLink(lat, lng)).toBeNull();
  });
});
