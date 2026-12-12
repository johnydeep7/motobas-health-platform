import { BadRequestException, Body, Controller, Get, Header, Param, ParseUUIDPipe, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { DirectoryServicesService } from './directory-services.service';
import { DirectoryListingsService } from './directory-listings.service';
import { DirectoryClaimsService } from './directory-claims.service';
import { FacilityPageService } from '../facility/facility.service';
import { clientIp } from '../common/client-ip';

@Controller('directory')
export class DirectoryController {
  constructor(
    private readonly directory: DirectoryServicesService,
    private readonly placeListings: DirectoryListingsService,
    private readonly facility: FacilityPageService,
    private readonly claims: DirectoryClaimsService,
  ) {}

  @Get('services/:serviceId/slots')
  listPublicSlots(@Param('serviceId', new ParseUUIDPipe()) serviceId: string, @Query('date') date?: string) {
    if (!date) throw new BadRequestException('date query parameter is required (YYYY-MM-DD)');
    return this.directory.listPublicSlots(serviceId, date);
  }

  @Get('listings')
  listings(@Query('specialty') specialty?: string, @Query('village') village?: string, @Query('kind') kind?: string, @Query('q') q?: string, @Query('group') group?: string) {
    return this.placeListings.listPublicListings({ specialty, village, kind, q, group });
  }

  /**
   * «أنا صاحب المكان»: a name, a phone number and a word, and the owner gets a request to review. No account, no
   * password, and nothing about the place changes until he approves.
   */
  @Post('listings/:id/claim')
  @Header('Cache-Control', 'no-store')
  claimPlace(@Req() req: Request, @Param('id', new ParseUUIDPipe()) id: string, @Body() body: { name?: string; phone?: string; message?: string }) {
    return this.claims.submit(id, { name: body?.name ?? '', phone: body?.phone ?? '', message: body?.message }, clientIp(req));
  }

  /** Every village the directory holds a place in, with how many, so each one has a page of its own. */
  @Get('village-pages')
  villagePages() { return this.placeListings.listVillagePages(); }

  /** The speciality index: every group a patient can pick, with how many places are in it today. */
  @Get('specialties')
  specialties() { return this.placeListings.listSpecialties(); }

  /** «أقرب ميعاد النهاردة»: the next bookable slots of today, one per service. */
  @Get('today-slots')
  todaySlots(@Query('limit') limit?: string) {
    const n = Number(limit);
    return this.placeListings.listTodaySlots(Number.isFinite(n) && n > 0 ? Math.floor(n) : 6);
  }

  /** What a visitor can book at this place, once an admin has linked it to an organisation. */
  @Get('listings/:id/booking')
  listingBooking(@Param('id', new ParseUUIDPipe()) id: string) { return this.directory.listingBooking(id); }

  @Get('villages')
  villages() { return this.placeListings.listVillages(); }

  @Get('areas')
  areas() { return this.placeListings.listAreas(); }

  /** Public page of one clinic: what the clinic publishes, its doctors and its bookable services. */
  @Get('clinics/:branchId')
  getClinic(@Param('branchId', new ParseUUIDPipe()) branchId: string) { return this.directory.getPublicClinic(branchId); }

  /** Every facility with a public page, for the sitemap. */
  @Get('places')
  places() { return this.placeListings.listPublicPlaces(); }

  /** One photo a facility uploaded for its page. Cached hard: a photo never changes once it is stored. */
  @Get('branches/:branchId/photos/:photoId')
  async photo(@Param('branchId', new ParseUUIDPipe()) branchId: string, @Param('photoId', new ParseUUIDPipe()) photoId: string, @Query('size') size: string | undefined, @Res() res: Response) {
    const photo = await this.facility.readPhoto(branchId, photoId, size === 'thumb' ? 'thumb' : 'full');
    res.setHeader('Content-Type', photo.mimeType);
    res.setHeader('Content-Length', String(photo.data.length));
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    res.setHeader('Content-Disposition', 'inline');
    res.end(photo.data);
  }

  @Get('services/:serviceId')
  getService(@Param('serviceId', new ParseUUIDPipe()) serviceId: string) { return this.directory.getPublicService(serviceId); }

  @Get('services')
  listServices(@Query('q') query?: string, @Query('villageId', new ParseUUIDPipe({ optional: true })) villageId?: string, @Query('category') category?: string) {
    return this.directory.listPublicServices({ query, villageId, category });
  }
}
