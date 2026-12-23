import { Body, Controller, Get, Header, Post } from '@nestjs/common';
import { IsString, Length, Matches } from 'class-validator';
import { OtpService, otpRequired } from './otp.service';
import { normalizePhone } from '../booking/phone';

class OtpRequestDto {
  @IsString() @Matches(/^\+?[0-9]{8,15}$/) phone!: string;
}
class OtpVerifyDto extends OtpRequestDto {
  @IsString() @Length(6, 6) @Matches(/^[0-9]{6}$/) code!: string;
}

@Controller('bookings/otp')
export class OtpController {
  constructor(private readonly otp: OtpService) {}
  /** Lets the apps hide the phone-code step while verification is switched off. */
  @Get('config')
  @Header('Cache-Control', 'no-store')
  config() {
    return { required: otpRequired() };
  }
  @Post('request')
  @Header('Cache-Control', 'no-store')
  request(@Body() body: OtpRequestDto) {
    return this.otp.request(normalizePhone(body.phone));
  }
  @Post('verify')
  @Header('Cache-Control', 'no-store')
  verify(@Body() body: OtpVerifyDto) {
    return this.otp.verify(normalizePhone(body.phone), body.code);
  }
}
