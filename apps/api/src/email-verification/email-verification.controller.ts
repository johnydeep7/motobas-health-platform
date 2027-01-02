import { Body, Controller, Header, HttpCode, Post } from '@nestjs/common';
import { IsEmail, IsString, Length } from 'class-validator';
import { EmailVerificationService } from './email-verification.service';

export class SendVerificationDto {
  @IsEmail({}, { message: 'الإيميل مش صحيح.' })
  email!: string;
}

export class ConfirmVerificationDto {
  @IsEmail({}, { message: 'الإيميل مش صحيح.' })
  email!: string;

  @IsString()
  @Length(6, 6, { message: 'الكود ٦ أرقام.' })
  code!: string;
}

/** Public: send a code to an account's email, and confirm it with the six digits. */
@Controller('public/email-verification')
export class EmailVerificationController {
  constructor(private readonly verification: EmailVerificationService) {}

  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  send(@Body() body: SendVerificationDto) {
    return this.verification.send(body.email);
  }

  @Post('confirm')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  confirm(@Body() body: ConfirmVerificationDto) {
    return this.verification.confirm(body.email, body.code);
  }
}
