import { Type } from 'class-transformer';
import { OrganizationType } from '../../generated/prisma/client';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PHONE_INPUT, PHONE_INPUT_OR_EMPTY } from '../../common/phone-input';

/** Read from the Prisma enum so a new organization type can never be rejected here. */
const ORG_TYPES = Object.values(OrganizationType);
const ORG_STATUSES = ['UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED', 'SUSPENDED'] as const;
const CATEGORIES = ['CONSULTATION', 'LAB_TEST', 'RADIOLOGY_EXAM', 'OTHER'] as const;
const MODES = ['DIRECT', 'REQUEST', 'CONTACT_ONLY'] as const;
// «فني معمل» sits beside the clinic's five: the owner can give it only inside a laboratory, and the service refuses it
// everywhere else, so the panel and the lab's own team screen offer the same list.
const ROLES = ['OWNER', 'MANAGER', 'DOCTOR', 'RECEPTION', 'STAFF', 'LABORATORY'] as const;

/** Stored upper-case, like the imported directory; lower-case input is accepted and normalised in the service. */
const LISTING_KINDS = [
  'HOSPITAL',
  'CLINIC',
  'DOCTOR',
  'PHARMACY',
  'FAMILY_HEALTH_UNIT',
  'LAB',
  'RADIOLOGY',
  'OPTICS',
  'MEDICAL_SUPPLIES',
  'hospital',
  'clinic',
  'doctor',
  'pharmacy',
  'family_health_unit',
  'lab',
  'radiology',
  'optics',
  'medical_supplies',
];

/** Every destructive call carries the reason and the exact name of what is being removed. */
export class DeleteDto {
  @IsString() @Length(5, 500) reason!: string;
  @IsString() @Length(1, 200) confirmName!: string;
}
/** Status changes and other guarded actions only need a reason. */
export class ReasonDto {
  @IsString() @Length(5, 500) reason!: string;
}

export class VillageDto {
  @IsUUID() districtId!: string;
  @IsString() @Length(2, 120) nameAr!: string;
}
export class VillageUpdateDto {
  @IsOptional() @IsUUID() districtId?: string;
  @IsOptional() @IsString() @Length(2, 120) nameAr?: string;
}
export class DistrictDto {
  @IsUUID() governorateId!: string;
  @IsString() @Length(2, 100) nameAr!: string;
}

export class OwnerSeedDto {
  @IsEmail() @MaxLength(254) email!: string;
  @IsOptional() @IsString() @Length(2, 120) displayName?: string;
  @IsOptional() @IsString() @Length(10, 72) temporaryPassword?: string;
}
export class BranchSeedDto {
  @IsUUID('4', { message: 'اختار القرية من القائمة' }) villageId!: string;
  @IsString({ message: 'اكتب اسم الفرع' }) @Length(2, 160, { message: 'اسم الفرع من حرفين لـ 160 حرف' }) name!: string;
  @IsString({ message: 'اكتب عنوان الفرع' }) @Length(2, 300, { message: 'العنوان من حرفين لـ 300 حرف' }) addressLine!: string;
  @IsOptional() @IsString() @MaxLength(500) directions?: string;
  @IsOptional() @IsString() @Matches(PHONE_INPUT) phone?: string;
  @IsOptional() @IsNumber() @Min(-90) @Max(90) latitude?: number;
  @IsOptional() @IsNumber() @Min(-180) @Max(180) longitude?: number;
}
export class BranchUpdateDto {
  @IsOptional() @IsUUID() villageId?: string;
  @IsOptional() @IsString() @Length(2, 160) name?: string;
  @IsOptional() @IsString() @Length(2, 300) addressLine?: string;
  @IsOptional() @IsString() @MaxLength(500) directions?: string;
  @IsOptional() @IsString() @Matches(PHONE_INPUT) phone?: string | null;
  /** «واتساب المكان»: the number the branch's WhatsApp buttons open; empty means «use its own mobile phone». */
  @IsOptional() @IsString() @Matches(PHONE_INPUT_OR_EMPTY) whatsappNumber?: string | null;
  /** Whether this branch shows WhatsApp buttons at all. */
  @IsOptional() @IsBoolean() whatsappEnabled?: boolean;
  @IsOptional() @IsNumber() @Min(-90) @Max(90) latitude?: number;
  @IsOptional() @IsNumber() @Min(-180) @Max(180) longitude?: number;
}
export class OrganizationCreateDto {
  @IsString() @Length(2, 180) name!: string;
  @IsIn(ORG_TYPES as unknown as string[]) type!: (typeof ORG_TYPES)[number];
  @IsOptional() @IsIn(['UNVERIFIED', 'VERIFIED'] as string[]) status?: 'UNVERIFIED' | 'VERIFIED';
  /**
   * «المنشأة الجديدة تبدأ إزاي»: AUTO is a confirmed appointment on a published time, CONFIRM is a request the clinic
   * confirms. Left out, the facility takes the platform's policy for new facilities, which is AUTO unless the owner
   * changed it.
   */
  @IsOptional() @IsIn(['AUTO', 'CONFIRM'] as string[]) bookingAcceptance?: 'AUTO' | 'CONFIRM';
  @IsOptional() @ValidateNested() @Type(() => BranchSeedDto) branch?: BranchSeedDto;
  @IsOptional() @ValidateNested() @Type(() => OwnerSeedDto) owner?: OwnerSeedDto;
}
/** «خطة العيادة»: the owner sets it from the clinic's card, with the reason kept in the audit log. */
export class OrganizationPlanDto {
  @IsIn(['FREE', 'TIER_1', 'TIER_2']) plan!: string;
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}

export class OrganizationUpdateDto {
  @IsOptional() @IsString() @Length(2, 180) name?: string;
  @IsOptional() @IsIn(ORG_TYPES as unknown as string[]) type?: (typeof ORG_TYPES)[number];
  @IsOptional() @IsString() @MaxLength(1200) description?: string | null;
  /** The section the place is listed under. The admin sets it when the owner did not, or corrects it. */
  @IsOptional() @IsString() @Length(2, 120) specialtyAr?: string | null;
  /** Pins the facility to the top of the results. Only shows as «إعلان» while the FEATURED_PLACEMENT switch is on. */
  @IsOptional() @IsBoolean() isFeatured?: boolean;
}
export class OrganizationStatusDto {
  @IsIn(ORG_STATUSES as unknown as string[]) status!: (typeof ORG_STATUSES)[number];
  @IsString() @Length(5, 500) reason!: string;
}

export class MedicalServiceDto {
  @IsString() @Length(2, 180) nameAr!: string;
  @IsOptional() @IsString() @MaxLength(180) nameEn?: string;
  @IsIn(CATEGORIES as unknown as string[]) category!: (typeof CATEGORIES)[number];
  @IsOptional() @IsString() @MaxLength(1000) description?: string;
}
export class MedicalServiceUpdateDto {
  @IsOptional() @IsString() @Length(2, 180) nameAr?: string;
  @IsOptional() @IsString() @MaxLength(180) nameEn?: string;
  @IsOptional() @IsIn(CATEGORIES as unknown as string[]) category?: (typeof CATEGORIES)[number];
  @IsOptional() @IsString() @MaxLength(1000) description?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

/**
 * The organisation-wide booking switch: AUTO confirms a booking instantly, CONFIRM turns it into a request the clinic
 * confirms. One value, applied to every service the facility offers.
 */
export class BookingAcceptanceDto {
  @IsIn(['AUTO', 'CONFIRM']) acceptance!: 'AUTO' | 'CONFIRM';
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

/**
 * «الإلغاء قبل الميعاد»: how many hours before the appointment this clinic's patients can still cancel online.
 * `null` puts the clinic back on the platform default (two hours), which is what a clinic that never chose gets.
 */
export class CancelCutoffDto {
  @ValidateIf((o: CancelCutoffDto) => o.hours !== null)
  @IsInt({ message: 'اكتب عدد ساعات صحيح' })
  @Min(0, { message: 'أقل قيمة صفر ساعة' })
  @Max(168, { message: 'أقصى قيمة ١٦٨ ساعة' })
  hours!: number | null;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

/** «وحدات العيادة»: the clinic's kind, and each module's own switch. */
export class ClinicKindDto {
  @IsOptional() @IsIn(['DENTAL', 'PHYSIO', null]) kind?: 'DENTAL' | 'PHYSIO' | null;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class ClinicModuleDto {
  @IsIn(['DENTAL', 'PHYSIO']) module!: 'DENTAL' | 'PHYSIO';
  @IsBoolean() enabled!: boolean;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class QueueSwitchDto {
  @IsBoolean({ message: 'enabled لازم تكون true أو false' }) enabled!: boolean;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}

export class BranchServiceCreateDto {
  @IsUUID() medicalServiceId!: string;
  @IsOptional() @IsUUID() doctorId?: string;
  @IsOptional() @IsIn(MODES as unknown as string[]) bookingMode?: (typeof MODES)[number];
  @IsOptional() @IsInt() @Min(5) @Max(480) durationMinutes?: number;
  @IsOptional() @IsInt() @Min(0) @Max(120) bufferMinutes?: number;
  @IsOptional() @IsInt() @Min(1) @Max(100) capacity?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1000000) price?: number;
  @IsOptional() @IsString() @MaxLength(1000) preparationInstructions?: string;
  @IsOptional() @IsBoolean() homeCollectionAvailable?: boolean;
  @IsOptional() @IsBoolean() acceptsOnlinePayment?: boolean;
}
export class BranchServiceUpdateDto {
  @IsOptional() @IsUUID() doctorId?: string;
  /** The platform admin's final say on whether patients may read this service's price. */
  @IsOptional() @IsBoolean() priceVerified?: boolean;
  @IsOptional() @IsBoolean() clearDoctor?: boolean;
  @IsOptional() @IsIn(MODES as unknown as string[]) bookingMode?: (typeof MODES)[number];
  @IsOptional() @IsInt() @Min(5) @Max(480) durationMinutes?: number;
  @IsOptional() @IsInt() @Min(0) @Max(120) bufferMinutes?: number;
  @IsOptional() @IsInt() @Min(1) @Max(100) capacity?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(1000000) price?: number;
  /**
   * «الاسم»: the name is one catalogue row shared by every branch that offers the service, so this renames it for all
   * of them. The panel says how many before he saves, and the audit log records the number the rename reached.
   */
  @IsOptional() @IsString() @MaxLength(180) nameAr?: string;
  @IsOptional() @IsString() @MaxLength(1000) preparationInstructions?: string;
  @IsOptional() @IsBoolean() homeCollectionAvailable?: boolean;
  @IsOptional() @IsBoolean() acceptsOnlinePayment?: boolean;
}

/**
 * «حوّل المكان لمنشأة»: one directory place becomes a facility. The reason is required, because every conversion is a
 * line in the audit log that a later reader has to be able to judge.
 */
export class ListingConvertOneDto {
  @IsString() @Length(5, 500) reason!: string;
  /** The village to put the branch in, when the place's own village name is not the one the admin wants. */
  @IsOptional() @IsUUID() villageId?: string;
}

/**
 * The same for a batch. `dryRun` answers with what would happen, place by place, and writes nothing: it is the count
 * the owner approves before a single row changes.
 */
export class ListingConversionDto {
  @IsString() @Length(5, 500) reason!: string;
  /** How many places this run takes. Left out, a dry run covers every place that is not a facility yet. */
  @IsOptional() @IsInt() @Min(1) @Max(50) limit?: number;
  /** Exact places to convert, when the owner picked them from the list instead of taking the next batch. */
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsUUID(undefined, { each: true }) ids?: string[];
  @IsOptional() @IsUUID() villageId?: string;
  @IsOptional() @IsBoolean() dryRun?: boolean;
}

export class DoctorCreateDto {
  @IsString() @Length(2, 160) fullName!: string;
  @IsOptional() @IsString() @MaxLength(1500) professionalBio?: string;
  @IsOptional() @IsString() @MaxLength(300) credentialRef?: string;
  @IsOptional() @IsIn(['UNVERIFIED', 'VERIFIED'] as string[]) verification?: 'UNVERIFIED' | 'VERIFIED';
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsUUID(undefined, { each: true }) specialtyIds?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsUUID(undefined, { each: true }) branchIds?: string[];
  /** Optional sign-in account for the doctor. Without it the profile has no login of its own. */
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @Length(2, 120) accountName?: string;
  @IsOptional() @IsString() @Length(8, 72) temporaryPassword?: string;
  @IsOptional() @IsUUID() organizationId?: string;
  @IsOptional() @IsUUID() branchId?: string;
  /** Length of one appointment for this doctor, in minutes. Defaults to 20. */
  @IsOptional() @IsInt() @Min(5) @Max(240) defaultAppointmentMinutes?: number;
  /** A link to a picture of the doctor. */
  @IsOptional() @IsString() @MaxLength(500) photoUrl?: string;
}
/**
 * One switch in «الظهور»: whether the doctor's own page is open to patients. It is the same field the public profile
 * editor writes, exposed on its own so a list of every doctor can be turned on and off without opening an editor.
 */
export class DoctorVisibilityDto {
  @IsBoolean() published!: boolean;
}

export class DoctorUpdateDto {
  @IsOptional() @IsString() @Length(2, 160) fullName?: string;
  @IsOptional() @IsString() @MaxLength(1500) professionalBio?: string;
  @IsOptional() @IsString() @MaxLength(300) credentialRef?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsUUID(undefined, { each: true }) specialtyIds?: string[];
  @IsOptional() @IsString() @MaxLength(500) photoUrl?: string;
  /**
   * How this doctor's income is counted: the price of each completed visit, or a percentage of what those visits brought
   * in. This is the one setting the doctor's own screen reads, so the number there is never a second opinion.
   */
  @IsOptional() @IsIn(['PER_VISIT', 'SHARE']) incomeBasis?: 'PER_VISIT' | 'SHARE';
  @IsOptional() @IsInt() @Min(0) @Max(100) incomeSharePercent?: number;
}
export class DoctorLinkDto {
  @IsUUID() branchId!: string;
}
/**
 * One section of the town's medical ground, as the owner writes it in the panel.
 *
 * `key` is the stable name a link uses; it is chosen once and never changes when the Arabic name is edited, so a link a
 * patient shared keeps working. `aliases` are the words the places already use for this section, which is what lets a
 * place's own label find it without anyone re-typing its speciality.
 */
export class SpecialtyDto {
  @IsString() @Length(2, 120) nameAr!: string;
  @IsOptional() @IsString() @MaxLength(120) nameEn?: string;
  @IsOptional() @IsString() @MaxLength(80) @Matches(/^[a-z0-9-]+$/) key?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(60, { each: true }) aliases?: string[];
  @IsOptional() @IsIn(['SPECIALITY', 'PLACE_TYPE']) kind?: string;
  @IsOptional() @IsInt() @Min(0) @Max(100000) sortOrder?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

/**
 * «وسم تشخيص»: the short Arabic label a doctor puts on a visit beside his note, so the clinic can count similar cases
 * later without reading anyone's note. The owner writes the list; nothing here is fixed in code.
 */
export class DiagnosisTagDto {
  @IsString() @Length(2, 80) nameAr!: string;
  @IsOptional() @IsInt() @Min(0) @Max(100000) sortOrder?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

/** The whole tag list in the order he dragged it into. Ids he left out keep their place at the end. */
export class DiagnosisTagReorderDto {
  @IsArray() @ArrayMaxSize(500) @IsUUID('4', { each: true }) ids!: string[];
}

/** The whole list in the order the owner dragged it into. Ids he left out keep their place at the end. */
export class SpecialtyReorderDto {
  @IsArray() @ArrayMaxSize(500) @IsUUID('4', { each: true }) ids!: string[];
}

export class SourceDto {
  @IsOptional() @IsString() @MaxLength(500) url?: string;
  @IsOptional() @IsString() @MaxLength(300) label?: string;
}
export class ListingCreateDto {
  @IsIn(LISTING_KINDS) kind!: string;
  @IsString() @Length(2, 200) nameAr!: string;
  @IsString() @Length(2, 120) specialtyAr!: string;
  @IsString() @Length(2, 120) villageNameAr!: string;
  @IsOptional() @IsString() @MaxLength(300) addressText?: string;
  @IsOptional() @IsNumber() @Min(-90) @Max(90) latitude?: number;
  @IsOptional() @IsNumber() @Min(-180) @Max(180) longitude?: number;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsString() @MaxLength(600) notes?: string;
  @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => SourceDto) sources!: SourceDto[];
}
export class ListingUpdateDto {
  @IsOptional() @IsIn(LISTING_KINDS) kind?: string;
  @IsOptional() @IsString() @Length(2, 200) nameAr?: string;
  @IsOptional() @IsString() @Length(2, 120) specialtyAr?: string;
  @IsOptional() @IsString() @Length(2, 120) villageNameAr?: string;
  @IsOptional() @IsString() @MaxLength(300) addressText?: string;
  @IsOptional() @IsNumber() @Min(-90) @Max(90) latitude?: number;
  @IsOptional() @IsNumber() @Min(-180) @Max(180) longitude?: number;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsString() @MaxLength(600) notes?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => SourceDto) sources?: SourceDto[];
  /** Pins the place to the top of the directory. Only shows as «إعلان» while the FEATURED_PLACEMENT switch is on. */
  @IsOptional() @IsBoolean() isFeatured?: boolean;
  /** Where it sits among the pinned places of its own speciality: 1 is first. Null puts it back in the unnumbered group. */
  @IsOptional() @ValidateIf((_, value) => value !== null) @IsInt() @Min(1) @Max(999) featuredRank?: number | null;
  @IsString() @Length(5, 500) reason!: string;
}

/**
 * One switch from the directory list: the place is shown on the public pages or hidden from them.
 * Hiding is not deleting: every field stays, and the audit log records who hid it and when.
 */
export class ListingVisibilityDto {
  @IsBoolean() active!: boolean;
  @IsOptional() @IsString() @Length(3, 500) reason?: string;
}

/** One open window of one weekday, as HH:MM in the place's own local time. */
export class ListingHoursWindowDto {
  @IsString() @Matches(/^([01]?\d|2[0-3]):[0-5]\d$/) opensAt!: string;
  @IsString() @Matches(/^([01]?\d|2[0-3]):[0-5]\d$/) closesAt!: string;
  /** True when the window runs past midnight, so a closing time earlier than its opening time is a late night, not a mistake. */
  @IsOptional() @IsBoolean() endsNextDay?: boolean;
}

/** One weekday: closed, open for one or more windows, or nothing at all when its hours are unknown. */
export class ListingHoursDayDto {
  @IsInt() @Min(0) @Max(6) weekday!: number;
  @IsBoolean() closed!: boolean;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @ValidateNested({ each: true })
  @Type(() => ListingHoursWindowDto)
  windows?: ListingHoursWindowDto[];
}

/** The full week as the admin editor sends it: every day is stated, so saving can also clear a day. */
export class ListingHoursDto {
  @IsOptional() @IsString() @MaxLength(300) note?: string;
  @IsArray() @ArrayMaxSize(7) @ValidateNested({ each: true }) @Type(() => ListingHoursDayDto) days!: ListingHoursDayDto[];
  @IsString() @Length(5, 500) reason!: string;
}

export class UserStatusDto {
  @IsIn(['ACTIVE', 'SUSPENDED'] as string[]) status!: 'ACTIVE' | 'SUSPENDED';
  @IsString() @Length(5, 500) reason!: string;
}
/**
 * The admin sets a password on a clinic or staff account: either typed (and held to the platform's minimum length) or
 * generated by the server, which is the only case where the value ever comes back, once, in the response.
 */
export class UserPasswordDto {
  @IsOptional() @IsIn(['typed', 'generate'] as string[]) mode?: 'typed' | 'generate';
  @IsOptional() @IsString() @MaxLength(200) temporaryPassword?: string;
  @IsString() @Length(5, 500) reason!: string;
}
export class MemberAddDto {
  @IsEmail() @MaxLength(254) email!: string;
  @IsOptional() @IsString() @Length(2, 120) displayName?: string;
  @IsIn(ROLES as unknown as string[]) role!: (typeof ROLES)[number];
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsString() @Length(10, 72) temporaryPassword?: string;
  @IsString() @Length(5, 500) reason!: string;
}
export class MemberStatusDto {
  @IsIn(['ACTIVE', 'REVOKED'] as string[]) status!: 'ACTIVE' | 'REVOKED';
  @IsString() @Length(5, 500) reason!: string;
}
export class AdminPasswordDto {
  @IsString() @Length(1, 200) currentPassword!: string;
  @IsString() @Length(16, 200) newPassword!: string;
}
export class DistrictUpdateDto {
  @IsString() @Length(2, 100) nameAr!: string;
}

export class UserUpdateDto {
  @IsOptional() @IsString() @Length(2, 120) displayName?: string;
  @IsOptional() @IsEmail() @MaxLength(254) email?: string;
  @IsOptional() @IsString() @Matches(/^\+?[0-9]{8,15}$/) phone?: string;
  @IsString() @Length(5, 500) reason!: string;
}

export class AdminProfileDto {
  @IsOptional() @IsString() @Length(2, 120) displayName?: string;
  @IsOptional() @IsEmail() @MaxLength(254) email?: string;
  @IsString() @Length(1, 200) currentPassword!: string;
}
