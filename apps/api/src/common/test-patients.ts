/**
 * «زيارة تجريبية»: the visits the platform may still write a patient's birth date, sex or diagnosis tag on while the
 * switches for those are off.
 *
 * The owner's rule, 24 December 2026: no new health data is collected on real patients until the consent, retention and
 * legal review is settled (Egypt's law 151/2020). The build and the testing continue on test data, so the server accepts
 * a write on a test visit even with the switches closed - and on nothing else.
 *
 * A test visit is one whose phone number the owner listed in `TEST_PATIENT_PHONES` (comma separated, any format). The
 * list is empty by default, and an empty list means "no test visits at all": with the switches closed nothing can be
 * written, which is the safe way round for a variable somebody forgot to set.
 *
 * The comparison is on the last nine digits, so `+20 100 123 4567`, `01001234567` and `00201001234567` are the same
 * number without any caller having to normalize what it sends.
 */
const lastNine = (value: string) => value.replace(/\D/g, '').slice(-9);

/** The numbers the owner listed as test patients, normalized to their last nine digits. Read per call: it is tiny. */
export function testPatientPhones(): string[] {
  return (process.env.TEST_PATIENT_PHONES ?? '')
    .split(',')
    .map((entry) => lastNine(entry))
    .filter(Boolean);
}

/** Whether this phone number is one the owner listed as a test patient. */
export function isTestPatient(phone: string | null | undefined): boolean {
  if (!phone) return false;
  const tail = lastNine(phone);
  if (tail.length < 9) return false;
  return testPatientPhones().includes(tail);
}
