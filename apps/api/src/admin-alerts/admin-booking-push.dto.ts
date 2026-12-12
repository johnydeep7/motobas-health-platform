import { Transform, Type } from 'class-transformer';
import { IsString, Length, Matches, ValidateNested } from 'class-validator';
import { HTTPS_URL, PushSubscriptionDto } from '../patient-push/patient-push.dto';

const trimmed = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/**
 * A browser the signed-in administrator turned the booking alerts on in. The subscription is the same shape the
 * patient reminders already accept, because it is the same browser mechanism; only the owner of the row differs.
 */
export class AdminPushSubscribeDto {
  @ValidateNested() @Type(() => PushSubscriptionDto) subscription!: PushSubscriptionDto;
}

export class AdminPushUnsubscribeDto {
  @Transform(trimmed) @IsString() @Length(12, 500) @Matches(HTTPS_URL, { message: 'عنوان الإشعارات مش صحيح.' }) endpoint!: string;
}
