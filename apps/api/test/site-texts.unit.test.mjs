// «النصوص»: the list of sentences the code ships, and the two rules the panel and the page depend on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SITE_TEXTS, SITE_TEXT_DEFAULTS, SITE_TEXT_GROUPS, SITE_TEXT_GROUP_AR, isSiteTextKey } from '@motobas/contracts';

/**
 * Two groups hold several pages, and each page names its own keys: «صفحات القانون» carries privacy.*, terms.* and
 * delete.*, and «حذف بياناتك» carries delete.*. Those are listed here rather than renamed, because a sentence the owner
 * already edited in the panel is stored by its key: renaming the key would orphan his words.
 */
const PAGE_PREFIXES = { legal: ['privacy', 'terms', 'delete'], 'delete-account': ['delete'] };

test('every key is unique, and belongs to the group it says it does', () => {
  const keys = SITE_TEXTS.map((entry) => entry.key);
  assert.equal(new Set(keys).size, keys.length, 'a repeated key would make one sentence overwrite another');
  for (const entry of SITE_TEXTS) {
    assert.ok(SITE_TEXT_GROUPS.includes(entry.group), `${entry.key} names a real group`);
    const page = entry.key.split('.')[0];
    assert.ok(
      entry.key.startsWith(`${entry.group}.`) || (PAGE_PREFIXES[entry.group] ?? []).includes(page),
      `${entry.key} belongs to ${entry.group}`,
    );
  }
});

test('every sentence has words, and a label the panel can show', () => {
  for (const entry of SITE_TEXTS) {
    assert.ok(entry.defaultAr.trim().length > 0, `${entry.key} has a sentence`);
    assert.ok(entry.label.trim().length > 0, `${entry.key} has a label`);
  }
  assert.deepEqual(Object.keys(SITE_TEXT_DEFAULTS).sort(), SITE_TEXTS.map((entry) => entry.key).sort());
});

test('every group the list uses has an Arabic name in the panel', () => {
  for (const group of SITE_TEXT_GROUPS) assert.ok(SITE_TEXT_GROUP_AR[group], group);
});

test('a key is the platform’s own, or it is not', () => {
  assert.equal(isSiteTextKey('about.title'), true);
  assert.equal(isSiteTextKey('about.nothing'), false);
  assert.equal(isSiteTextKey('constructor'), false, 'an inherited name is not a key');
});
