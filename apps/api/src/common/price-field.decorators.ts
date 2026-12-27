import { applyDecorators } from '@nestjs/common';
import { IsInt, IsOptional, Max, Min, ValidateIf } from 'class-validator';

/**
 * One money field in whole Egyptian pounds, and one whole count, validated the same way everywhere.
 *
 * Every price the owner sets — a package's month and year, a placement, a one-time fee — is optional, whole pounds, never
 * below zero, and a null is «غير محدد»: a cleared field is not a zero, because zero is a price and blank is not. The
 * messages keep his Arabic and name the field, so the panel says which number it refused rather than «قيمة غير صحيحة».
 *
 * They live here because the same six lines were being copied into two DTOs and four fields, and a rule copied is a rule
 * that drifts: one place decides what a money field accepts.
 */
export function EgpField(label: string, max: number) {
  return applyDecorators(
    IsOptional(),
    ValidateIf((_, value) => value !== null),
    IsInt({ message: `${label} لازم يكون رقم صحيح بالجنيه.` }),
    Min(0, { message: `${label} ما ينفعش يكون أقل من صفر.` }),
    Max(max, { message: `${label} أكبر من أي رقم معقول. راجع الرقم.` }),
  );
}

/** The same rules for a count that is not money: how many clinics, how many days. */
export function WholeCountField(label: string, max: number) {
  return applyDecorators(
    IsOptional(),
    ValidateIf((_, value) => value !== null),
    IsInt({ message: `${label} لازم يكون رقم صحيح.` }),
    Min(0, { message: `${label} ما ينفعش يكون أقل من صفر.` }),
    Max(max, { message: `${label} أكبر من أي رقم معقول. راجع الرقم.` }),
  );
}
