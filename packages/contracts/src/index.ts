export type PublicBookingMode = 'DIRECT' | 'REQUEST';
export type PublicBookingStatus = 'PENDING' | 'CONFIRMED';

export interface CreateBookingRequest {
  branchServiceId: string;
  mode: PublicBookingMode;
  patientName: string;
  patientPhone: string;
  idempotencyKey: string;
  slotId?: string;
  preferredStartAt?: string;
  operationalNote?: string;
  /** The patient's explicit agreement to the booking notice, and the version of the text the page showed. */
  consentAccepted?: boolean;
  consentVersion?: string;
}

export interface CreateBookingResponse {
  id: string;
  publicReference: string;
  status: PublicBookingStatus;
  mode: PublicBookingMode;
  replayed: boolean;
}
