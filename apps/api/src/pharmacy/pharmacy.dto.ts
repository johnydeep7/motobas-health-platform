import { ArrayMaxSize, IsArray, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

/** One product the patient picked from the pharmacy's catalogue. */
export class PharmacyOrderLineDto {
  @IsUUID() itemId!: string;
  @IsInt() @Min(1) @Max(20) quantity!: number;
}

/** A patient's order from the pharmacy's page: a name, a number, and the items. Nothing else is asked. */
export class PharmacyOrderDto {
  @IsUUID() branchId!: string;
  @IsString() @MaxLength(160) patientName!: string;
  @IsString() @MaxLength(20) patientPhone!: string;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => PharmacyOrderLineDto)
  items!: PharmacyOrderLineDto[];
}

/** The one move the pharmacy makes on an order. */
export class PharmacyOrderMoveDto {
  @IsString() @MaxLength(20) status!: string;
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}
