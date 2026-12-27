// «إعدادات قايمة الانتظار»: the words of the notification, and what a database that never saved a row runs with.
// Pure functions: no database, no server, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WAITLIST_DEFAULTS, effectiveWaitlistSettings, fillOfferText } from '../dist/waitlist/waitlist.settings.js';

test('a database that never saved a row runs with the shipped values', () => {
  assert.deepEqual(effectiveWaitlistSettings(null), WAITLIST_DEFAULTS);
  assert.equal(WAITLIST_DEFAULTS.enabled, true, 'the owner approved the feature, so it ships on');
});

test('a saved row wins, and a nonsense number reads as the shipped one', () => {
  const saved = effectiveWaitlistSettings({ enabled: false, notifyCount: 5, pushTitleAr: 'عنوان', pushBodyAr: '' });
  assert.equal(saved.enabled, false);
  assert.equal(saved.notifyCount, 5);
  assert.equal(saved.pushTitleAr, 'عنوان');
  assert.equal(saved.pushBodyAr, WAITLIST_DEFAULTS.pushBodyAr, 'an empty body is not a notification with no words');

  assert.equal(
    effectiveWaitlistSettings({ enabled: null, notifyCount: 99, pushTitleAr: null, pushBodyAr: null }).notifyCount,
    WAITLIST_DEFAULTS.notifyCount,
  );
  assert.equal(
    effectiveWaitlistSettings({ enabled: null, notifyCount: 0, pushTitleAr: null, pushBodyAr: null }).notifyCount,
    WAITLIST_DEFAULTS.notifyCount,
  );
});

test('the four facts the panel promises are filled in, and anything else is left exactly as typed', () => {
  const vars = { clinic: 'عيادة النور', service: 'كشف', when: 'السبت ١٠:٣٠', minutes: '15' };
  assert.equal(
    fillOfferText('{clinic} · {service} — {when} · عندك {minutes} دقيقة', vars),
    'عيادة النور · كشف — السبت ١٠:٣٠ · عندك 15 دقيقة',
  );
  assert.equal(fillOfferText('{اسم} فتح', vars), '{اسم} فتح', 'a stray brace is shown, never swallowed');
});
