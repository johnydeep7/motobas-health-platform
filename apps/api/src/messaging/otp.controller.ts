import { Body, Controller, Header, Post } from '@nestjs/common';
import { IsString, Length, Matches } from 'class-validator';
import { OtpService } from './otp.service';
import { normalizePhone } from '../booking/phone';

class OtpRequestDto { @IsString() @Matches(/^\+?[0-9]{8,15}$/) phone!: string; }
class OtpVerifyDto extends OtpRequestDto { @IsString() @Length(6, 6) @Matches(/^[0-9]{6}$/) code!: string; }

@Controller('bookings/otp')
export class OtpController {
  constructor(private readonly otp: OtpService) {}
  @Post('request') @Header('Cache-Control', 'no-store')
  request(@Body() body: OtpRequestDto) { return this.otp.request(normalizePhone(body.phone)); }
  @Post('verify') @Header('Cache-Control', 'no-store')
  verify(@Body() body: OtpVerifyDto) { return this.otp.verify(normalizePhone(body.phone), body.code); }
}
