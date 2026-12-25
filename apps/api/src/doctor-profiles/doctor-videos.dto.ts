import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { MAX_DOCTOR_VIDEOS } from './doctor-videos';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** A pasted YouTube link. The id is read out of it on the server; a link that is not a video is refused with a reason. */
export class AddDoctorVideoDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(500) url!: string;
  /** The doctor's own line about the video. Empty means no caption on the page. */
  @Transform(trim) @IsOptional() @IsString() @MaxLength(120) titleAr?: string;
}

/** Editing a video in place: the words, and whether the page shows it. An empty title clears the caption. */
export class UpdateDoctorVideoDto {
  @Transform(trim) @IsOptional() @IsString() @MaxLength(120) titleAr?: string;
  @IsOptional() @IsBoolean() isVisible?: boolean;
}

/** The whole order at once, so two moves in a row cannot leave two videos on the same position. */
export class ReorderDoctorVideosDto {
  @IsArray() @ArrayMaxSize(MAX_DOCTOR_VIDEOS) @ArrayUnique() @IsUUID(undefined, { each: true }) ids!: string[];
}
