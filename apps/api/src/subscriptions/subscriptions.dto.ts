import { IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Max, Min } from 'class-validator';

/** One period the owner records for a clinic: the stage, when it starts and ends, and what was agreed. No money moves. */
export class RecordSubscriptionDto {
  @IsUUID('4', { message: 'اختار العيادة.' })
  organizationId!: string;

  @IsString({ message: 'اكتب المرحلة.' })
  @Length(1, 40, { message: 'اسم المرحلة أطول من 40 حرف.' })
  stageKey!: string;

  @IsString({ message: 'تاريخ البداية لازم يكون تاريخ.' })
  startsAt!: string;

  @IsString({ message: 'تاريخ الانتهاء لازم يكون تاريخ.' })
  endsAt!: string;

  @IsOptional()
  @IsInt({ message: 'السعر لازم يكون رقم صحيح.' })
  @Min(0)
  @Max(1_000_000)
  amountEgp?: number | null;

  @IsOptional()
  @IsInt({ message: 'أيام السماح لازم تكون رقم صحيح.' })
  @Min(0)
  @Max(60)
  graceDays?: number;

  @IsOptional()
  @IsString()
  @Length(0, 300)
  noteAr?: string | null;
}

export class MarkPaidDto {
  @IsOptional()
  @IsString()
  paidAt?: string;
}

export class SubscriptionStatusDto {
  @IsIn(['ACTIVE', 'GRACE', 'SUSPENDED', 'ENDED'], { message: 'حالة مش معروفة.' })
  status!: 'ACTIVE' | 'GRACE' | 'SUSPENDED' | 'ENDED';
}
