/**
 * What a patient can actually do with a service today, worked out once so every page says the same thing.
 *
 * DIRECT is the only mode that needs a schedule: the patient picks one of the facility's published slots. A DIRECT
 * service with no open slot has nothing to offer, so it reports NO_SLOTS and the page sends the patient to the phone
 * instead of opening a booking form that cannot be sent. REQUEST needs no schedule at all (the patient asks for a day
 * and the facility confirms), and CONTACT_ONLY is a phone call.
 *
 * This is why a laboratory can take bookings from the day it is created: its tests default to REQUEST, and it only
 * shows bookable slots once it has published working hours and generated them, exactly like a clinic.
 */
export type PublicBookingState = 'BOOKABLE' | 'REQUEST' | 'CONTACT_ONLY' | 'NO_SLOTS';

export function publicBookingState(bookingMode: string, nextSlotAt: Date | null | undefined): PublicBookingState {
  if (bookingMode === 'CONTACT_ONLY') return 'CONTACT_ONLY';
  if (bookingMode === 'REQUEST') return 'REQUEST';
  return nextSlotAt ? 'BOOKABLE' : 'NO_SLOTS';
}
