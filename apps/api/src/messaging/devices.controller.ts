import { Body, Controller, Delete, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { IsIn, IsString, Length, Matches } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedRequest, SessionAuthGuard } from '../auth/guards/session-auth.guard';

class DeviceDto {
  @IsString() @Length(10, 200) @Matches(/^(Expo|Exponent)PushToken\[[A-Za-z0-9_-]+\]$/, { message: 'Invalid push token' }) token!: string;
  @IsIn(['android', 'ios']) platform!: string;
}
class DeviceRemoveDto {
  @IsString() @Length(10, 200) token!: string;
}

@Controller('devices')
@UseGuards(SessionAuthGuard)
export class DevicesController {
  constructor(private readonly prisma: PrismaService) {}

  /** Registers (or moves to the current user) a push token. Staff devices only receive "new booking" alerts without patient data. */
  @Post()
  @HttpCode(204)
  async register(@Req() req: AuthenticatedRequest, @Body() body: DeviceDto) {
    await this.prisma.deviceToken.upsert({
      where: { token: body.token },
      create: { userId: req.authUser!.id, token: body.token, platform: body.platform },
      update: { userId: req.authUser!.id, platform: body.platform, lastSeenAt: new Date() },
    });
  }

  @Delete()
  @HttpCode(204)
  async unregister(@Req() req: AuthenticatedRequest, @Body() body: DeviceRemoveDto) {
    await this.prisma.deviceToken.deleteMany({ where: { token: body.token, userId: req.authUser!.id } });
  }
}
