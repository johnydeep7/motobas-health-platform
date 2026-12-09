#!/usr/bin/env node
/**
 * Runs on EAS after the dependencies are installed (npm script `eas-build-post-install`) and stops the build when the
 * app has no usable API address. The alternative is a build that installs, opens, and shows nothing because it is
 * pointed at a server that does not exist on the phone. Failing here costs two minutes; failing on a reviewer's phone
 * costs a rejection.
 *
 * The rule: EXPO_PUBLIC_API_BASE_URL must be set, must be https, and must not be a loopback address. A local run
 * (`npx expo start`) is unaffected because this only enforces during an EAS build.
 */
const raw = (process.env.EXPO_PUBLIC_API_BASE_URL ?? '').trim();
const isEasBuild = process.env.EAS_BUILD === 'true';

if (!isEasBuild) {
  console.log('[check-api-url] not an EAS build, skipping');
  process.exit(0);
}

const fail = (message) => {
  console.error('');
  console.error('BUILD STOPPED: EXPO_PUBLIC_API_BASE_URL is not usable.');
  console.error(`  ${message}`);
  console.error('  Set it in apps/mobile/eas.json for this build profile (production: https://motobas-api.onrender.com/api/v1).');
  console.error('');
  process.exit(1);
};

if (!raw) fail('It is missing, so the app would fall back to http://localhost:4000 and ship dead.');
if (!/^https:\/\//i.test(raw)) fail(`It is "${raw}", which is not https. A release build may not talk over plain HTTP.`);
if (/localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]/i.test(raw)) fail(`It points at this machine ("${raw}"), which a phone cannot reach.`);

console.log(`[check-api-url] ok: ${raw}`);
