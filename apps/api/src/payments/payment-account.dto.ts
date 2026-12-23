import { IsIn, ArrayMaxSize, ArrayMinSize, IsArray, IsString, Length } from 'class-validator';

/** The clinic's own Paymob keys. Sent over HTTPS by the clinic owner, stored encrypted, never returned. */
export class PaymentAccountDto {
  @IsString() @Length(8, 200) publicKey!: string;
  @IsString() @Length(8, 300) secretKey!: string;
  @IsString() @Length(8, 300) hmacSecret!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) integrationIds!: Array<number | string>;
}

export class PaymentDestinationDto {
  @IsIn(['CLINIC', 'PLATFORM']) destination!: 'CLINIC' | 'PLATFORM';
}
