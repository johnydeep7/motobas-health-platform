import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

/**
 * «الروشتة»: what the doctor writes on one visit.
 *
 * The diagnosis is free text on purpose. It is not a DiagnosisTag and it does not read the visit note: the tag list is
 * the owner's, the note sits behind VISIT_LOG, and a prescription has to be writable on a clinic that has opened
 * neither. The doctor types what he sees, and the prescription keeps his words.
 */

/** One medicine. The name is the only required part: a dose the doctor did not write is a gap, not an error. */
export class PrescriptionItemDto {
  @IsString() @MaxLength(180) nameAr!: string;
  @IsOptional() @IsString() @MaxLength(120) doseAr?: string | null;
  @IsOptional() @IsString() @MaxLength(120) durationAr?: string | null;
  @IsOptional() @IsString() @MaxLength(300) instructionsAr?: string | null;
}

/** The whole prescription in one save: the doctor writes it on one screen and saves it once. */
export class SavePrescriptionDto {
  @IsOptional() @IsString() @MaxLength(300) diagnosisAr?: string | null;
  @IsOptional() @IsString() @MaxLength(1200) notesAr?: string | null;
  /**
   * The medicines, in the order he wrote them. Empty is a real answer: a doctor who saved a prescription and then
   * removed every line means «no medicines», and the row stays so the visit does not silently look unwritten.
   */
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => PrescriptionItemDto)
  items!: PrescriptionItemDto[];
  /**
   * «مدة الكود»: how long the pharmacist's code stays good — one day, three, or seven. Left out means «leave the code
   * as it is», and null means «stop sharing»: the code stops working now.
   */
  @IsOptional()
  @IsIn([1, 3, 7])
  shareDays?: 1 | 3 | 7 | null;
}

/** What the pharmacist's screen sends when he hands one medicine over. */
export class DispensePrescriptionItemDto {
  @IsString() @MaxLength(60) itemId!: string;
}
