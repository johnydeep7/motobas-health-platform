#!/usr/bin/env node
/**
 * Stops a build whose app has no usable API address. The alternative is a build that installs, opens, and shows nothing
 * because it is pointed at a server that does not exist on the phone. Failing here costs two minutes; failing on a
 * reviewer's phone costs a rejection, and failing silently in CI costs days: on 2026-12-13 a cached APK kept pointing at
 * the suspended motobas-api host for a whole evening while every run reported "the flows failed".
 *
 * Runs in two places:
 *   - EAS, through the `eas-build-post-install` script, which sets EAS_BUILD=true;
 *   - the CI gradle build (.github/workflows/app-e2e.yml), which calls it with --enforce, because that path sets the
 *     address itself and used to have no guard at all.
 *
 * The rule: EXPO_PUBLIC_API_BASE_URL must be set, must be https, and must not be a loopback address. A local run
 * (`npx expo start`) is unaffected because neither path applies there.
 */
const raw = (process.env.EXPO_PUBLIC_API_BASE_URL ?? '').trim();
const isEasBuild = process.env.EAS_BUILD === 'true';
const enforced = process.argv.includes('--enforce') || process.env.CHECK_API_URL_ENFORCE === '1';

if (!isEasBuild && !enforced) {
  console.log('[check-api-url] not a release build, skipping');
  process.exit(0);
}

const fail = (message) => {
  console.error('');
  console.error('BUILD STOPPED: EXPO_PUBLIC_API_BASE_URL is not usable.');
  console.error(`  ${message}`);
  console.error('  Set it in apps/mobile/eas.json for this build profile (production: https://motobas-web.onrender.com/api/v1).');
  console.error('');
  process.exit(1);
};

if (!raw) fail('It is missing, so the app would fall back to http://localhost:4000 and ship dead.');
if (!/^https:\/\//i.test(raw)) fail(`It is "${raw}", which is not https. A release build may not talk over plain HTTP.`);
if (/localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]/i.test(raw)) fail(`It points at this machine ("${raw}"), which a phone cannot reach.`);

console.log(`[check-api-url] ok: ${raw}`);
