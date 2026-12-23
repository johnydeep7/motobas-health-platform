// The quick words under the search box: the four that were live keep their links, and an older stored row reads back
// into the shape the panel now edits. Run: node --test apps/api/test/home-quick-chips.unit.test.mjs (after build:api)
import test from 'node:test';
import assert from 'node:assert/strict';
import { CHIP_SECTIONS, DEFAULT_CHIPS, MAX_CHIPS, chipHref, normalizeChip } from '../dist/homepage/homepage.defaults.js';

test('the four words that were live keep exactly the links they had', () => {
  assert.deepEqual(
    DEFAULT_CHIPS.map((chip) => [chip.label, chipHref(chip)]),
    [
      ['مواعيد النهاردة', '#today-slots'],
      ['مفتوح الآن', '#open-now'],
      ['أسنان', `/search?q=${encodeURIComponent('أسنان')}`],
      ['معامل التحاليل', `/search?q=${encodeURIComponent('معامل التحاليل')}`],
    ],
  );
  assert.ok(DEFAULT_CHIPS.every((chip) => chip.enabled));
  assert.equal(MAX_CHIPS, 8);
});

test('every section a word may jump to is a section the page carries', () => {
  for (const anchor of CHIP_SECTIONS) assert.equal(chipHref({ kind: 'section', target: anchor }), `#${anchor}`);
  assert.ok(CHIP_SECTIONS.includes('today-slots') && CHIP_SECTIONS.includes('open-now'));
});

test('a row from the older panel reads back as a section, a search or a link', () => {
  assert.deepEqual(normalizeChip({ label: 'مفتوح الآن', href: '#open-now' }), {
    label: 'مفتوح الآن',
    kind: 'section',
    target: 'open-now',
    enabled: true,
  });
  assert.deepEqual(normalizeChip({ label: 'أسنان', href: `/search?q=${encodeURIComponent('أسنان')}` }), {
    label: 'أسنان',
    kind: 'search',
    target: 'أسنان',
    enabled: true,
  });
  assert.deepEqual(normalizeChip({ label: 'تواصل', href: '/contact' }), {
    label: 'تواصل',
    kind: 'link',
    target: '/contact',
    enabled: true,
  });
});

test('a word he hid stays in the list, off', () => {
  assert.deepEqual(normalizeChip({ label: 'أسنان', kind: 'search', target: 'أسنان', enabled: false }), {
    label: 'أسنان',
    kind: 'search',
    target: 'أسنان',
    enabled: false,
  });
});

test('a word that points nowhere is not a word', () => {
  assert.equal(normalizeChip({ label: 'مجهول', kind: 'section', target: 'not-a-section' }), null);
  assert.equal(normalizeChip({ label: 'مجهول', kind: 'link', target: 'javascript:alert(1)' }), null);
  assert.equal(normalizeChip({ label: 'مجهول', kind: 'search', target: '   ' }), null);
  assert.equal(normalizeChip({ label: '   ', kind: 'search', target: 'أسنان' }), null);
  assert.equal(normalizeChip({ label: 'مجهول', href: 'mailto:someone@example.com' }), null);
  assert.equal(normalizeChip(null), null);
});

test('a search word keeps its words readable, and its address is encoded', () => {
  const chip = normalizeChip({ label: 'معامل التحاليل', kind: 'search', target: 'معامل التحاليل' });
  assert.equal(chip.target, 'معامل التحاليل');
  assert.equal(chipHref(chip), `/search?q=${encodeURIComponent('معامل التحاليل')}`);
});
