import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, Length } from 'class-validator';
import { PlatformAdminGuard, PlatformAdminRequest } from '../platform-admin/platform-admin.guard';
import { AdsService } from './ads.service';
import { AdCreateDto, AdDeleteDto, AdImageDto, AdUpdateDto } from './ads.dto';
import { FeaturesService } from './features.service';

/** The switch flip. The reason is optional: turning something on or off is not destructive. */
export class FeatureToggleDto {
  @IsBoolean() enabled!: boolean;
  @IsOptional() @IsString() @Length(3, 500) reason?: string;
}

/**
 * One place for the owner to see and flip every switch this release added, and to run the ad spaces those switches
 * turn on. Nothing here publishes anything by itself: the switch decides whether the public pages look for it.
 */
@UseGuards(PlatformAdminGuard)
@Controller('platform-admin/manage')
export class AdminGrowthController {
  constructor(
    private readonly features: FeaturesService,
    private readonly ads: AdsService,
  ) {}

  @Get('features')
  listFeatures() {
    return this.features.list();
  }

  @Patch('features/:key')
  async setFeature(@Req() req: PlatformAdminRequest, @Param('key') key: string, @Body() body: FeatureToggleDto) {
    const saved = await this.features.set(req.platformAdmin!.id, key, body.enabled, body.reason);
    return { ...saved, labelAr: saved.labelAr, descriptionAr: saved.descriptionAr };
  }

  @Get('ads')
  listAds() {
    return this.ads.list();
  }

  @Post('ads')
  createAd(@Req() req: PlatformAdminRequest, @Body() body: AdCreateDto) {
    return this.ads.create(req.platformAdmin!.id, body);
  }

  @Patch('ads/:id')
  updateAd(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: AdUpdateDto) {
    return this.ads.update(req.platformAdmin!.id, id, body);
  }

  @Delete('ads/:id')
  deleteAd(@Req() req: PlatformAdminRequest, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: AdDeleteDto) {
    return this.ads.remove(req.platformAdmin!.id, id, body.reason);
  }

  /** What the panel calls before saving, so an oversized or mislabelled image is refused before the ad exists. */
  @Post('ads/preview')
  preview(@Body() body: AdImageDto) {
    return this.ads.preview(body);
  }
}
