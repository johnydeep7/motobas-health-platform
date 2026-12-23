import type { VerificationStatus } from '../generated/prisma/client';

/**
 * One rule, in one place: whether a patient may book an offering at all.
 *
 * The public service page, the clinic page, the home page's free appointments, the slots a page offers and the booking
 * endpoint all answer that question, and they have to answer it the same way. They did not: the pages required the
 * medical service to be active and the booking endpoint did not, so the admin panel's own answer — «عطّلها بدل ما
 * تمسحها» for a service a clinic already uses — left the service bookable through a stale page, the app, or a direct
 * request. Each of those surfaces asks this file now instead of restating the conditions in SQL.
 *
 * Booking mode is deliberately not part of it. A service a clinic only takes by phone is still a real, visible
 * service, and refusing the online booking is a separate answer with its own message.
 */
export type BookableService = {
  /** The offering: this clinic's row for the service. */
  isActive: boolean;
  /** The service itself, as the platform defined it. Deactivating it hides every clinic's offering of it. */
  medicalService: { isActive: boolean };
  /** The place the offering belongs to, and the clinic behind it. */
  branch: { isActive: boolean; organization: { verificationStatus: VerificationStatus } };
  /** The doctor who delivers it, when one is attached. An unverified doctor is not offered to a patient anywhere. */
  doctor?: { verification: VerificationStatus } | null;
};

/** True when every switch is on and every verification is done: the only condition under which a patient may book. */
export function serviceIsBookable(service: BookableService): boolean {
  return (
    service.isActive &&
    service.medicalService.isActive &&
    service.branch.isActive &&
    service.branch.organization.verificationStatus === 'VERIFIED' &&
    (!service.doctor || service.doctor.verification === 'VERIFIED')
  );
}
