import { IsIn, IsInt, IsOptional, IsString, Length, Max, Min, ValidateIf } from 'class-validator';
import {
  NEW_FACILITY_BOOKING_ACCEPTANCE_VALUES,
  RULES,
  type NewFacilityBookingAcceptance,
} from './platform-rules.defaults';

const r = RULES;

/**
 * One save from «قواعد المنصة». Every rule is optional so the panel sends only what he touched, and each one carries the
 * same range the panel draws: a rule the server would refuse is a rule the screen should not offer.
 *
 * The numbers are the product's behaviour, not decoration — a limit of zero bookings or a window that ends before it
 * starts would break the site quietly — so each field names its own bounds and its own Arabic refusal.
 */
export class UpdatePlatformRulesDto {
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: `${r.maxActiveBookingsPerPhone.label}: لازم يكون رقم صحيح.` })
  @Min(r.maxActiveBookingsPerPhone.min, { message: `${r.maxActiveBookingsPerPhone.label}: أقل قيمة ${r.maxActiveBookingsPerPhone.min}.` })
  @Max(r.maxActiveBookingsPerPhone.max, { message: `${r.maxActiveBookingsPerPhone.label}: أقصى قيمة ${r.maxActiveBookingsPerPhone.max}.` })
  maxActiveBookingsPerPhone?: number | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: `${r.maxBookingsPerPhonePerHour.label}: لازم يكون رقم صحيح.` })
  @Min(r.maxBookingsPerPhonePerHour.min, {
    message: `${r.maxBookingsPerPhonePerHour.label}: أقل قيمة ${r.maxBookingsPerPhonePerHour.min}.`,
  })
  @Max(r.maxBookingsPerPhonePerHour.max, {
    message: `${r.maxBookingsPerPhonePerHour.label}: أقصى قيمة ${r.maxBookingsPerPhonePerHour.max}.`,
  })
  maxBookingsPerPhonePerHour?: number | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: `${r.pendingRequestTtlHours.label}: لازم يكون رقم صحيح.` })
  @Min(r.pendingRequestTtlHours.min, { message: `${r.pendingRequestTtlHours.label}: أقل قيمة ${r.pendingRequestTtlHours.min} ساعة.` })
  @Max(r.pendingRequestTtlHours.max, { message: `${r.pendingRequestTtlHours.label}: أقصى قيمة ${r.pendingRequestTtlHours.max} ساعة.` })
  pendingRequestTtlHours?: number | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: `${r.waitlistHoldMinutes.label}: لازم يكون رقم صحيح.` })
  @Min(r.waitlistHoldMinutes.min, { message: `${r.waitlistHoldMinutes.label}: أقل قيمة ${r.waitlistHoldMinutes.min} دقيقة.` })
  @Max(r.waitlistHoldMinutes.max, { message: `${r.waitlistHoldMinutes.label}: أقصى قيمة ${r.waitlistHoldMinutes.max} دقيقة.` })
  waitlistHoldMinutes?: number | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: `${r.defaultCancelCutoffHours.label}: لازم يكون رقم صحيح.` })
  @Min(r.defaultCancelCutoffHours.min, { message: `${r.defaultCancelCutoffHours.label}: أقل قيمة ${r.defaultCancelCutoffHours.min} ساعة.` })
  @Max(r.defaultCancelCutoffHours.max, {
    message: `${r.defaultCancelCutoffHours.label}: أقصى قيمة ${r.defaultCancelCutoffHours.max} ساعة.`,
  })
  defaultCancelCutoffHours?: number | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: `${r.reminderFromMinute.label}: لازم تكون ساعة صحيحة.` })
  @Min(0, { message: `${r.reminderFromMinute.label}: الساعة لازم تكون بين 00:00 و23:59.` })
  @Max(1439, { message: `${r.reminderFromMinute.label}: الساعة لازم تكون بين 00:00 و23:59.` })
  reminderFromMinute?: number | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: `${r.reminderToMinute.label}: لازم تكون ساعة صحيحة.` })
  @Min(0, { message: `${r.reminderToMinute.label}: الساعة لازم تكون بين 00:00 و23:59.` })
  @Max(1439, { message: `${r.reminderToMinute.label}: الساعة لازم تكون بين 00:00 و23:59.` })
  reminderToMinute?: number | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: `${r.eveningFromMinute.label}: لازم تكون ساعة صحيحة.` })
  @Min(0, { message: `${r.eveningFromMinute.label}: الساعة لازم تكون بين 00:00 و23:59.` })
  @Max(1439, { message: `${r.eveningFromMinute.label}: الساعة لازم تكون بين 00:00 و23:59.` })
  eveningFromMinute?: number | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: `${r.eveningToMinute.label}: لازم تكون ساعة صحيحة.` })
  @Min(0, { message: `${r.eveningToMinute.label}: الساعة لازم تكون بين 00:00 و23:59.` })
  @Max(1439, { message: `${r.eveningToMinute.label}: الساعة لازم تكون بين 00:00 و23:59.` })
  eveningToMinute?: number | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: `${r.reminderMinLeadMinutes.label}: لازم يكون رقم صحيح.` })
  @Min(r.reminderMinLeadMinutes.min, { message: `${r.reminderMinLeadMinutes.label}: أقل قيمة ${r.reminderMinLeadMinutes.min} دقيقة.` })
  @Max(r.reminderMinLeadMinutes.max, { message: `${r.reminderMinLeadMinutes.label}: أقصى قيمة ${r.reminderMinLeadMinutes.max} دقيقة.` })
  reminderMinLeadMinutes?: number | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: `${r.maxLiveAnnouncements.label}: لازم يكون رقم صحيح.` })
  @Min(r.maxLiveAnnouncements.min, { message: `${r.maxLiveAnnouncements.label}: أقل قيمة ${r.maxLiveAnnouncements.min}.` })
  @Max(r.maxLiveAnnouncements.max, { message: `${r.maxLiveAnnouncements.label}: أقصى قيمة ${r.maxLiveAnnouncements.max}.` })
  maxLiveAnnouncements?: number | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: `${r.sessionHours.label}: لازم يكون رقم صحيح.` })
  @Min(r.sessionHours.min, { message: `${r.sessionHours.label}: أقل قيمة ${r.sessionHours.min} ساعة.` })
  @Max(r.sessionHours.max, { message: `${r.sessionHours.label}: أقصى قيمة ${r.sessionHours.max} ساعة.` })
  sessionHours?: number | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: `${r.maxFailedLogins.label}: لازم يكون رقم صحيح.` })
  @Min(r.maxFailedLogins.min, { message: `${r.maxFailedLogins.label}: أقل قيمة ${r.maxFailedLogins.min}.` })
  @Max(r.maxFailedLogins.max, { message: `${r.maxFailedLogins.label}: أقصى قيمة ${r.maxFailedLogins.max}.` })
  maxFailedLogins?: number | null;

  /**
   * «المنشأة الجديدة تبدأ إزاي»: the booking policy every new facility opens with. AUTO is a confirmed appointment on a
   * published time; CONFIRM is a request the clinic confirms, where the patient picks a day and no time. A null puts it
   * back on the shipped AUTO, which is the promise the product makes.
   */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsIn(NEW_FACILITY_BOOKING_ACCEPTANCE_VALUES as unknown as string[], {
    message: '«المنشأة الجديدة تبدأ إزاي»: الاختيار يكون «حجز مباشر» أو «طلب حجز».',
  })
  newFacilityBookingAcceptance?: NewFacilityBookingAcceptance | null;

  /** Why he moved it. Written into the change log beside the before and after values. */
  @IsOptional()
  @IsString()
  @Length(0, 300, { message: 'السبب أطول من ٣٠٠ حرف.' })
  reason?: string;
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: `${r.passwordMinLength.label}: لازم يكون رقم صحيح.` })
  @Min(r.passwordMinLength.min, { message: `${r.passwordMinLength.label}: أقل قيمة ${r.passwordMinLength.min}.` })
  @Max(r.passwordMinLength.max, { message: `${r.passwordMinLength.label}: أقصى قيمة ${r.passwordMinLength.max}.` })
  passwordMinLength?: number | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: `${r.patientEntryPerHour.label}: لازم يكون رقم صحيح.` })
  @Min(r.patientEntryPerHour.min, { message: `${r.patientEntryPerHour.label}: أقل قيمة ${r.patientEntryPerHour.min}.` })
  @Max(r.patientEntryPerHour.max, { message: `${r.patientEntryPerHour.label}: أقصى قيمة ${r.patientEntryPerHour.max}.` })
  patientEntryPerHour?: number | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: `${r.patientGooglePerHour.label}: لازم يكون رقم صحيح.` })
  @Min(r.patientGooglePerHour.min, { message: `${r.patientGooglePerHour.label}: أقل قيمة ${r.patientGooglePerHour.min}.` })
  @Max(r.patientGooglePerHour.max, { message: `${r.patientGooglePerHour.label}: أقصى قيمة ${r.patientGooglePerHour.max}.` })
  patientGooglePerHour?: number | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: `${r.patientEmailStartPerHour.label}: لازم يكون رقم صحيح.` })
  @Min(r.patientEmailStartPerHour.min, { message: `${r.patientEmailStartPerHour.label}: أقل قيمة ${r.patientEmailStartPerHour.min}.` })
  @Max(r.patientEmailStartPerHour.max, { message: `${r.patientEmailStartPerHour.label}: أقصى قيمة ${r.patientEmailStartPerHour.max}.` })
  patientEmailStartPerHour?: number | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: `${r.patientEmailStartPerPhonePerHour.label}: لازم يكون رقم صحيح.` })
  @Min(r.patientEmailStartPerPhonePerHour.min, {
    message: `${r.patientEmailStartPerPhonePerHour.label}: أقل قيمة ${r.patientEmailStartPerPhonePerHour.min}.`,
  })
  @Max(r.patientEmailStartPerPhonePerHour.max, {
    message: `${r.patientEmailStartPerPhonePerHour.label}: أقصى قيمة ${r.patientEmailStartPerPhonePerHour.max}.`,
  })
  patientEmailStartPerPhonePerHour?: number | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: `${r.patientEmailConfirmPerHour.label}: لازم يكون رقم صحيح.` })
  @Min(r.patientEmailConfirmPerHour.min, {
    message: `${r.patientEmailConfirmPerHour.label}: أقل قيمة ${r.patientEmailConfirmPerHour.min}.`,
  })
  @Max(r.patientEmailConfirmPerHour.max, {
    message: `${r.patientEmailConfirmPerHour.label}: أقصى قيمة ${r.patientEmailConfirmPerHour.max}.`,
  })
  patientEmailConfirmPerHour?: number | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt({ message: `${r.patientClinicConfirmPerHour.label}: لازم يكون رقم صحيح.` })
  @Min(r.patientClinicConfirmPerHour.min, {
    message: `${r.patientClinicConfirmPerHour.label}: أقل قيمة ${r.patientClinicConfirmPerHour.min}.`,
  })
  @Max(r.patientClinicConfirmPerHour.max, {
    message: `${r.patientClinicConfirmPerHour.label}: أقصى قيمة ${r.patientClinicConfirmPerHour.max}.`,
  })
  patientClinicConfirmPerHour?: number | null;
}
