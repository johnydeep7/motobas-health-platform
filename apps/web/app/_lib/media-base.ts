// The address of a picture the visitor's browser loads: a facility photo, an ad image. It is the site's own /api/v1 in
// both places, which next.config.ts forwards to the API, so it never depends on where the API answers.
// apiBase cannot serve here: inside the merged service the API answers on loopback (API_INTERNAL_URL=http://127.0.0.1:4000),
// so a server-rendered <img> built from it pointed every visitor at their own machine and the picture never loaded.
export const mediaBase = '/api/v1';
