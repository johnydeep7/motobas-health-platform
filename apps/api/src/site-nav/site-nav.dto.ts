import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsString, Length, ValidateNested } from 'class-validator';
import { NAV_ITEM_IDS, type NavItemId } from './site-nav.defaults';

const trimmed = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** One link: the word a visitor reads, and whether it is on the header. */
export class NavItemDto {
  @IsIn(NAV_ITEM_IDS as unknown as string[], { message: 'عنصر مش معروف في الناف بار.' }) id!: NavItemId;
  @Transform(trimmed) @IsString() @Length(1, 24, { message: 'اسم العنصر لازم يكون من حرف لـ ٢٤ حرف.' }) label!: string;
  @IsBoolean() enabled!: boolean;
}

/**
 * The whole header, in one save: the panel sends every item in the order it should appear, so moving one up is a
 * change of order in this list and nothing else. Items left out are simply not in the header.
 */
export class UpdateSiteNavDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'سيب عنصر واحد على الأقل في الناف بار.' })
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => NavItemDto)
  items!: NavItemDto[];
}
