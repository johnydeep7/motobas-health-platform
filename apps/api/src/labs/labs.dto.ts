import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsOptional, IsString, IsUUID, Length, Matches, MaxLength } from 'class-validator';
import { PHONE_INPUT } from '../common/phone-input';

/**
 * What a laboratory's request carries in, and what the lab is allowed to do to it.
 *
 * The public form and the lab's own desk send the same three things — a name, a number and the tests — so they share
 * one DTO and one set of checks. The only difference is where the branch comes from: the page sends it, the desk has it
 * in its own address.
 */

/** The name a person can actually be called by: two characters, and nothing that is only spaces. */
export class LabRequestDto {
  @IsUUID('4') branchId!: string;
  @IsString() @Length(2, 160) patientName!: string;
  @Matches(PHONE_INPUT, { message: 'رقم الموبايل مش صحيح. اكتبه زي 01012345678.' }) patientPhone!: string;
  /** The tests the patient picked from the lab's own catalogue. One at least: an empty request is not a request. */
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(12) @IsUUID('4', { each: true }) itemIds!: string[];
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

/** The same request, taken at the lab's desk for someone standing there. The branch is in the address. */
export class DeskLabRequestDto {
  @IsString() @Length(2, 160) patientName!: string;
  @Matches(PHONE_INPUT, { message: 'رقم الموبايل مش صحيح. اكتبه زي 01012345678.' }) patientPhone!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(12) @IsUUID('4', { each: true }) itemIds!: string[];
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

/** The one move the lab makes on a request. The state machine in the contracts package decides which are legal. */
export class LabOrderMoveDto {
  @IsIn(['IN_PROGRESS', 'READY', 'DELIVERED', 'CANCELLED']) status!: 'IN_PROGRESS' | 'READY' | 'DELIVERED' | 'CANCELLED';
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}
