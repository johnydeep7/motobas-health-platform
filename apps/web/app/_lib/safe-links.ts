// Links built from a value that did not come from a constant: a branch id the panel was opened with, or two
// coordinates somebody typed into the map fields.
//
// Two rules, both cheap. An id is reduced to the characters an id is made of before it goes into a path, so
// nothing in it can change the shape of the link or point somewhere else. A map link is only built from two
// coordinates that are real numbers inside the valid range, and never from text.
//
// This also closes the three js/xss-through-dom alerts CodeQL raised on the raw template strings in the
// facility panels (ClinicProfilePanel.tsx and FacilityPagePanel.tsx), and it keeps a stray character in an id
// from producing a link that looks fine in the panel and 404s for the patient.

/** The characters an id is allowed to carry into a path. */
const ID_CHARACTERS = /[^A-Za-z0-9_-]/g;

/** The public page of one facility, from the branch id the panel is working on. */
export function clinicPath(branchId: string): string {
  return `/clinic/${String(branchId ?? '').replace(ID_CHARACTERS, '')}`;
}

/** An OpenStreetMap link for two typed coordinates, or null when they are not a place on the map. */
export function mapLink(latitude: string, longitude: string): string | null {
  const latText = String(latitude ?? '').trim();
  const lngText = String(longitude ?? '').trim();
  if (latText === '' || lngText === '') return null;
  const lat = Number(latText);
  const lng = Number(lngText);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`;
}
