// Unit tests for the place-name guard: a public filter chip must never show a generated code or a single letter.
// Run: node --test apps/api/test/place-name.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { isReadablePlaceName } from '../dist/common/place-name.js';

const junk = [
  'V-am7b78d7aa',
  'V-amad373558',
  'V-ambc357a8d',
  'V-ambf863ced',
  'V-amc5beace4',
  'V-amf2948d81',
  'D-am7b78d7aa',
  'G-am7b78d7aa',
  'ق',
  'م',
  'ك',
  'ق03e6ce',
  'ق26e96c',
  'ق601b52',
  'قbce4a5',
  'قbd0113',
  'م03e6ce',
  'ك03e6ce',
  'ضواحي-قرية-39f1ac',
  'ضواحي-قرية-d4090f',
  'قرية-بدون-خدمة-39f1ac',
  'قرية-بدون-خدمة-d4090f',
  'مطوبس39f1ac',
  'كفر الشيخ39f1ac',
  'مطوبسd4090f',
  'قرية الاختبار',
  'قرية تجربة',
  'Test Village',
  '',
  '   ',
  null,
  undefined,
];

const real = ['مطوبس', 'أبو دنيا', 'إبيانة', 'الروس', 'منية المرشد', 'الجزيرة الخضراء', 'قمسيون غرب (الدوايدة)', 'كوم دميس', 'وقف بحري'];

test('generated codes and single letters are refused', () => {
  for (const name of junk) assert.equal(isReadablePlaceName(name), false, `should refuse ${JSON.stringify(name)}`);
});

test('real place names pass', () => {
  for (const name of real) assert.equal(isReadablePlaceName(name), true, `should accept ${JSON.stringify(name)}`);
});
