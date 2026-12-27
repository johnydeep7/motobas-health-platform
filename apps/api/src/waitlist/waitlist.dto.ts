import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { HTTPS_URL, PushSubscriptionDto } from '../patient-push/patient-push.dto';

const trimmed = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** «عايز أقرب ميعاد»: a name and a phone for a day that is full, exactly like the booking form, and no account. */
export class WaitlistJoinDto {
  @IsUUID() branchServiceId!: string;
  @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) dayKey!: string;
  @IsString() @MinLength(2) @MaxLength(120) patientName!: string;
  @IsString() @MinLength(8) @MaxLength(20) patientPhone!: string;
  /** The doctor they asked for. Left out means «أي دكتور». */
  @IsOptional() @IsUUID() doctorId?: string | null;
  @IsOptional() consentAccepted?: boolean;
  @IsOptional() @IsString() consentVersion?: string;
}

/** The pair a patient keeps from the join screen: the entry and its secret. */
export class WaitlistLinkDto {
  @Transform(trimmed) @IsUUID() entryId!: string;
  @Transform(trimmed) @IsString() @Length(16, 100) token!: string;
}

export class WaitlistOfferActionDto {
  @Transform(trimmed) @IsString() @Length(16, 100) token!: string;
}

export class WaitlistPushSubscribeDto {
  @Transform(trimmed) @IsUUID() entryId!: string;
  @Transform(trimmed) @IsString() @Length(16, 100) token!: string;
  @ValidateNested() @Type(() => PushSubscriptionDto) subscription!: PushSubscriptionDto;
}

export class WaitlistPushUnsubscribeDto {
  @Transform(trimmed) @IsUUID() entryId!: string;
  @Transform(trimmed) @IsString() @Length(16, 100) token!: string;
  @Transform(trimmed) @IsString() @Length(12, 500) @Matches(HTTPS_URL, { message: 'عنوان الإشعارات مش صحيح.' }) endpoint!: string;
}

/** One save from the panel: every field optional, and only what he sends is touched. */
export class UpdateWaitlistSettingsDto {
  @IsOptional() @IsBoolean() enabled?: boolean;
  @IsOptional() @IsInt() @Min(1) @Max(5) notifyCount?: number | null;
  @IsOptional() @IsString() @MaxLength(120) pushTitleAr?: string | null;
  @IsOptional() @IsString() @MaxLength(300) pushBodyAr?: string | null;
  @IsOptional() @IsInt() @Min(5) @Max(120) offerMinutes?: number | null;
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}
