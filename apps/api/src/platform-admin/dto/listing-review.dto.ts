import { IsIn, IsString, Length } from 'class-validator';

/**
 * A directory place is verified on the owner's word and can be sent back to unverified when that
 * word changes, so this endpoint accepts UNVERIFIED as well. Organisation and doctor reviews keep
 * their own stricter set (ReviewDto).
 */
export class ListingReviewDto {
  @IsIn(['VERIFIED', 'UNVERIFIED', 'REJECTED']) decision!: 'VERIFIED' | 'UNVERIFIED' | 'REJECTED';
  @IsString() @Length(5, 500) reason!: string;
}
