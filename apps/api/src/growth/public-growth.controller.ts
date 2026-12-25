import { BadRequestException, Controller, Get, Param, ParseUUIDPipe, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { AdsService } from './ads.service';
import { FeaturesService } from './features.service';

/**
 * What a public page asks before it draws anything new: which switches are on, and whether the ad space it has room
 * for holds something today. Both answers are booleans and one ad; nothing about the admin side leaves here.
 */
@Controller('public')
export class PublicGrowthController {
  constructor(
    private readonly features: FeaturesService,
    private readonly ads: AdsService,
  ) {}

  @Get('features')
  async switches() {
    return { switches: await this.features.publicMap() };
  }

  @Get('ads')
  async adsForPlacement(@Query('placement') placement?: string) {
    if (!placement)
      throw new BadRequestException({
        code: 'GROWTH_PLACEMENT_QUERY_PARAMETER_IS_REQUIRED_SEARCH',
        message: 'placement query parameter is required (SEARCH_TOP, HOME_BANNER or HOME_CHIPS_BANNER)',
      });
    return this.ads.listPublic(this.features.assertPlacement(placement));
  }

  /** One ad image. The address carries the version, so it is cached hard and a replaced picture gets a new address. */
  @Get('ads/:id/image')
  async image(@Param('id', new ParseUUIDPipe()) id: string, @Query('size') size: string | undefined, @Res() res: Response) {
    const image = await this.ads.readImage(id, size === 'small' ? 'small' : 'full');
    res.setHeader('Content-Type', image.mimeType);
    res.setHeader('Content-Length', String(image.data.length));
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    res.setHeader('Content-Disposition', 'inline');
    res.end(image.data);
  }
}
