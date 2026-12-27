/**
 * The path the router will actually act on: lower case, no repeated slashes, no trailing slash. Express matches
 * /API/V1/AUTH/LOGIN and /api/v1/auth/login/ to the same handler, so the rate-limit policy, the CSRF check and the
 * larger photo body all have to read the same path, or a caller gets an uncounted bucket by changing the case of a
 * URL, or a 3 MB body parser on a path that has no route.
 */
export const normalizePath = (path: string): string => {
  const lowered = path.toLowerCase().replace(/\/{2,}/g, '/');
  return lowered.length > 1 ? lowered.replace(/\/+$/, '') : lowered;
};

/**
 * The routes that accept a photo: the clinic's own panel, the platform admin's, and the owner's ad spaces. A photo arrives as
 * base64 JSON and is a few hundred kilobytes, so these two get the larger body parser.
 *
 * These are written out in full on purpose. The first version of this matched any path ending in /photos, which
 * meant an unauthenticated caller could make the API buffer 3 MB by posting to /anything/photos: no route needed,
 * because the parser runs before routing. Matching the real route shapes keeps the big buffer to the requests that
 * have a use for it.
 */
const PHOTO_UPLOAD_PATHS: readonly RegExp[] = [
  /^\/api\/v1\/organizations\/[^/]+\/branches\/[^/]+\/photos$/,
  /^\/api\/v1\/platform-admin\/manage\/branches\/[^/]+\/photos$/,
  // A visit document is a phone photo or a lab PDF, so the clinic's own route needs the larger parser too. The route
  // shape is matched in full, for the reason above: an unauthenticated caller must not be able to make the API buffer
  // megabytes by posting to a path that looks like an upload.
  /^\/api\/v1\/organizations\/[^/]+\/branches\/[^/]+\/bookings\/[^/]+\/attachments$/,
  // An ad space carries a wide banner plus a phone-sized copy of it, so it needs the larger parser as well.
  /^\/api\/v1\/platform-admin\/manage\/ads$/,
  /^\/api\/v1\/platform-admin\/manage\/ads\/[^/]+$/,
];

export const isPhotoUploadPath = (path: string): boolean => {
  const normalized = normalizePath(path);
  return PHOTO_UPLOAD_PATHS.some((pattern) => pattern.test(normalized));
};

/** The portrait editor sends one small image and the text it is saved with, not the larger ad/facility payload. */
export const isDoctorProfileUploadPath = (path: string): boolean =>
  /^\/api\/v1\/platform-admin\/manage\/doctors\/[0-9a-f-]{36}\/public-profile$/.test(normalizePath(path));
