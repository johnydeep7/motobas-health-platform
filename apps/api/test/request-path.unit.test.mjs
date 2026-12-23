// Unit tests for the request path the limiter, the CSRF check and the photo parser read.
// Run: node --test apps/api/test/request-path.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { isPhotoUploadPath, normalizePath } from '../dist/common/request-path.js';

const BRANCH = '/api/v1/organizations/c9a0caa4-2f9d-4c90-86f3-37911684e18d/branches/26a4a98e-5a98-4abf-a40e-a2ed878a6e06';

test('the two real photo routes get the larger parser', () => {
  assert.equal(isPhotoUploadPath(`${BRANCH}/photos`), true);
  assert.equal(isPhotoUploadPath('/api/v1/platform-admin/manage/branches/26a4a98e-5a98-4abf-a40e-a2ed878a6e06/photos'), true);
});

test('a path that only looks like a photo route does not', () => {
  assert.equal(isPhotoUploadPath('/api/v1/anything/photos'), false, 'no route needed to reach the parser, so the shape has to be exact');
  assert.equal(isPhotoUploadPath('/api/v1/bookings/photos'), false);
  assert.equal(isPhotoUploadPath(`${BRANCH}/photos/extra`), false, 'deeper paths are a different route');
  assert.equal(isPhotoUploadPath(`${BRANCH}/items/photos`), false);
  assert.equal(isPhotoUploadPath('/api/v1/organizations//branches//photos'), false, 'an empty segment is not a real id');
  assert.equal(isPhotoUploadPath(`${BRANCH}/photos/../photos`), false);
});

test('case, doubled slashes and a trailing slash all reach the same route, so they all match', () => {
  assert.equal(isPhotoUploadPath(`${BRANCH.toUpperCase()}/PHOTOS`), true);
  assert.equal(isPhotoUploadPath(`${BRANCH}/photos/`), true);
  assert.equal(
    isPhotoUploadPath(
      `/api//v1//organizations//c9a0caa4-2f9d-4c90-86f3-37911684e18d//branches//26a4a98e-5a98-4abf-a40e-a2ed878a6e06//photos`,
    ),
    true,
  );
});

test('the normalized path is what the router acts on', () => {
  assert.equal(normalizePath('/API/V1/AUTH/LOGIN/'), '/api/v1/auth/login');
  assert.equal(normalizePath('//api//v1//bookings'), '/api/v1/bookings');
  assert.equal(normalizePath('/'), '/');
});
