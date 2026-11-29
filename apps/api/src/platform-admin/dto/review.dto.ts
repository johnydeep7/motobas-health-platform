import { IsIn, IsString, Length } from 'class-validator';

export class ReviewDto {
  @IsIn(['VERIFIED', 'REJECTED']) decision!: 'VERIFIED' | 'REJECTED';
  @IsString() @Length(5, 500) reason!: string;
}
