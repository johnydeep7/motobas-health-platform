// The booking notice's current version, read from the API the suite is talking to.
//
// A public booking is only created after the patient agreed to the notice, and the agreement names the version the page
// showed. Tests take that version from the API instead of hard-coding it, so the suite keeps testing booking behaviour
// rather than failing the day the wording changes. Fetched once per process and cached.
const versions = new Map();

/** The fields every public booking body now needs. Spread it into the body: `{ ...base, ...(await consentFor(API)) }`. */
export async function consentFor(API) {
  if (!versions.has(API)) {
    const r = await fetch(`${API}/bookings/consent`);
    if (!r.ok) throw new Error(`GET /bookings/consent failed with ${r.status}`);
    versions.set(API, (await r.json()).version);
  }
  return { consentAccepted: true, consentVersion: versions.get(API) };
}
