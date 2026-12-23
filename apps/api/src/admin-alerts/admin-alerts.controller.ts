import { Body, Controller, Delete, Get, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { IsIn, IsString, Length, Matches } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';

class AdminDeviceDto {
  /** The same shape Expo issues, so a mistyped token is refused here instead of at the push service. */
  @IsString() @Length(10, 200) @Matches(/^(Expo|Exponent)PushToken\[[A-Za-z0-9_-]+\]$/, { message: 'Invalid push token' }) token!: string;
  @IsIn(['android', 'ios']) platform!: string;
}
class AdminDeviceRemoveDto {
  @IsString() @Length(10, 200) token!: string;
}

/**
 * The phones that get the owner's alerts. Registered from the admin build of the app with the administrator session,
 * so a token belongs to whoever is signed in as the owner and moves with him if he signs in on a new phone.
 */
@Controller('platform-admin/devices')
@UseGuards(PlatformAdminGuard)
export class AdminDevicesController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@Req() req: PlatformAdminRequest) {
    const devices = await this.prisma.platformAdminDeviceToken.findMany({
      where: { adminId: req.platformAdmin!.id },
      select: { id: true, platform: true, createdAt: true, lastSeenAt: true },
      orderBy: { lastSeenAt: 'desc' },
    });
    return { count: devices.length, devices };
  }

  @Post()
  @HttpCode(204)
  async register(@Req() req: PlatformAdminRequest, @Body() body: AdminDeviceDto) {
    await this.prisma.platformAdminDeviceToken.upsert({
      where: { token: body.token },
      create: { adminId: req.platformAdmin!.id, token: body.token, platform: body.platform },
      update: { adminId: req.platformAdmin!.id, platform: body.platform, lastSeenAt: new Date() },
    });
  }

  @Delete()
  @HttpCode(204)
  async unregister(@Req() req: PlatformAdminRequest, @Body() body: AdminDeviceRemoveDto) {
    await this.prisma.platformAdminDeviceToken.deleteMany({ where: { token: body.token, adminId: req.platformAdmin!.id } });
  }
}
