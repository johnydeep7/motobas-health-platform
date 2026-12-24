import { Transform } from 'class-transformer';
import { IsBoolean, IsDateString, IsEnum, IsOptional, IsString, Length, Matches, MaxLength, IsUUID } from 'class-validator';

export enum PublicBookingMode {
  DIRECT = 'DIRECT',
  REQUEST = 'REQUEST',
}

export enum PublicPaymentMethod {
  CASH_AT_CLINIC = 'CASH_AT_CLINIC',
  ONLINE = 'ONLINE',
}

/** The sex a booking records, when the patient or the desk gave it. Optional; see booking/patient-details.ts. */
export enum PatientGenderDto {
  MALE = 'MALE',
  FEMALE = 'FEMALE',
}

export class CreateBookingDto {
  @IsOptional() @IsEnum(PublicPaymentMethod) paymentMethod?: PublicPaymentMethod;
  @IsUUID() branchServiceId!: string;
  @IsEnum(PublicBookingMode) mode!: PublicBookingMode;
  @IsString() @Length(2, 120) @Matches(/\S/) patientName!: string;
  @IsString() @Matches(/^\+?[0-9]{8,15}$/) patientPhone!: string;
  /**
   * The patient's date of birth and sex, when the booking page asked and the patient answered. Both optional: a
   * booking without them is a normal booking, and the clinic's reports count it as «غير محدد».
   */
  @IsOptional() @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) patientBirthDate?: string;
  @IsOptional() @IsEnum(PatientGenderDto) patientGender?: PatientGenderDto;
  @IsOptional() @IsString() @Length(16, 128) idempotencyKey?: string;
  // Apps send an empty string when phone verification is switched off; treat it as "not provided".
  @Transform(({ value }) => (value === '' || value === null ? undefined : value))
  @IsOptional()
  @IsString()
  @Length(32, 100)
  verificationToken?: string;
  @IsOptional() @IsUUID() slotId?: string;
  @IsOptional() @IsDateString() preferredStartAt?: string;
  @IsOptional() @IsString() @MaxLength(300) operationalNote?: string;
  /**
   * The patient's explicit agreement to the booking notice. Public bookings need it; a staff phone booking is taken by
   * a person on the patient's behalf and carries none. The version is the one the page showed, so the stored record
   * can name the exact text that was agreed to instead of whatever the current text happens to be.
   */
  @IsOptional() @IsBoolean() consentAccepted?: boolean;
  @IsOptional() @IsString() @Length(1, 40) consentVersion?: string;
  /**
   * The token the booking page's Cloudflare Turnstile widget earned, when it was ready in time. Optional on purpose:
   * the token raises the caller's ceiling, and a page whose widget was slow, blocked or missing books exactly as it
   * did before Turnstile existed. See booking/turnstile.ts.
   */
  @IsOptional() @IsString() @MaxLength(2048) turnstileToken?: string;
}

export class StaffCreateBookingDto {
  @IsUUID() branchServiceId!: string;
  @IsUUID() slotId!: string;
  @IsString() @Length(2, 120) @Matches(/\S/) patientName!: string;
  @IsString() @Matches(/^\+?[0-9]{8,15}$/) patientPhone!: string;
  /** The desk may write the patient's birth date and sex while taking the booking on the phone; both optional. */
  @IsOptional() @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) patientBirthDate?: string;
  @IsOptional() @IsEnum(PatientGenderDto) patientGender?: PatientGenderDto;
  @IsOptional() @IsString() @Length(16, 128) idempotencyKey?: string;
  /**
   * The receptionist's attestation that the patient on the phone agreed to the booking notice. Most bookings here are
   * taken by phone, so this is the agreement for those: it is refused without it, and the row records who took it.
   */
  @IsOptional() @IsBoolean() consentAttested?: boolean;
}
