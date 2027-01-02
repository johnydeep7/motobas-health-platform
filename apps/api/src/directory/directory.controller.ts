import { BadRequestException, Body, Controller, Get, Header, Param, ParseUUIDPipe, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { DirectoryServicesService } from './directory-services.service';
import { DirectoryListingsService } from './directory-listings.service';
import { DirectoryClaimsService } from './directory-claims.service';
import { CatalogSearchService } from './catalog-search.service';
import { FacilityPageService } from '../facility/facility.service';
import { PublicDoctorProfilesService } from '../doctor-profiles/public-doctor-profiles.service';
import { sendDoctorPortrait } from '../doctor-profiles/doctor-profile-portrait';
import { clientIp } from '../common/client-ip';
import { getPublicCache, PUBLIC_READ_CACHE_CONTROL } from '../common/public-cache';

@Controller('directory')
export class DirectoryController {
  constructor(
    private readonly directory: DirectoryServicesService,
    private readonly placeListings: DirectoryListingsService,
    private readonly facility: FacilityPageService,
    private readonly claims: DirectoryClaimsService,
    private readonly catalog: CatalogSearchService,
    private readonly doctorProfiles: PublicDoctorProfilesService,
  ) {}

  /**
   * A public read: the same answer for every visitor, so a 30-second in-process cache sits in front of the query.
   * The header is set only once the read succeeded, so a 500 can never be handed to a shared cache as a cacheable
   * answer, and an error is always followed by a fresh attempt.
   */
  private async readThrough<T>(res: Response, key: string, load: () => Promise<T>, options: { cacheable?: boolean } = {}): Promise<T> {
    const value = await getPublicCache().get(key, load, options);
    res.setHeader('Cache-Control', PUBLIC_READ_CACHE_CONTROL);
    return value;
  }

  @Get('services/:serviceId/slots')
  listPublicSlots(@Param('serviceId', new ParseUUIDPipe()) serviceId: string, @Query('date') date?: string) {
    if (!date)
      throw new BadRequestException({
        code: 'DIRECTORY_DATE_QUERY_PARAMETER_IS_REQUIRED_YYYY',
        message: 'date query parameter is required (YYYY-MM-DD)',
      });
    return this.directory.listPublicSlots(serviceId, date);
  }

  /**
   * «عند مين الدوا أو التحليل ده؟»: a search inside the pharmacies' and labs' own catalogs. Same folding as the
   * place search, so «اسنان» and «أسنان» reach the same item, and a typed phrase is never held in the cache.
   */
  @Get('catalog')
  catalogSearch(@Res({ passthrough: true }) res: Response, @Query('q') q?: string) {
    return this.readThrough(res, `catalog:${(q ?? '').trim()}`, () => this.catalog.search(q ?? ''), { cacheable: false });
  }

  @Get('listings')
  listings(
    @Res({ passthrough: true }) res: Response,
    @Query('specialty') specialty?: string,
    @Query('village') village?: string,
    @Query('kind') kind?: string,
    @Query('q') q?: string,
    @Query('group') group?: string,
  ) {
    const search = (q ?? '').trim();
    const key = `listings:${specialty ?? ''}:${village ?? ''}:${kind ?? ''}:${group ?? ''}:${search}`;
    // A typed search is answered from the database every time and never stored: one key per phrase anyone types is
    // the only thing here that grows without a ceiling. Every filter-only listing is still cached for the TTL.
    return this.readThrough(res, key, () => this.placeListings.listPublicListings({ specialty, village, kind, q, group }), {
      cacheable: !search,
    });
  }

  /**
   * «أنا صاحب المكان»: a name, a phone number and a word, and the owner gets a request to review. No account, no
   * password, and nothing about the place changes until he approves.
   */
  @Post('listings/:id/claim')
  @Header('Cache-Control', 'no-store')
  claimPlace(
    @Req() req: Request,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: { name?: string; phone?: string; message?: string },
  ) {
    return this.claims.submit(id, { name: body?.name ?? '', phone: body?.phone ?? '', message: body?.message }, clientIp(req));
  }

  /** Every village the directory holds a place in, with how many, so each one has a page of its own. */
  @Get('village-pages')
  villagePages(@Res({ passthrough: true }) res: Response) {
    return this.readThrough(res, 'village-pages', () => this.placeListings.listVillagePages());
  }

  /** The speciality index: every group a patient can pick, with how many places are in it today. */
  @Get('specialties')
  specialties(@Res({ passthrough: true }) res: Response) {
    return this.readThrough(res, 'specialties', () => this.placeListings.listSpecialties());
  }

  /** «أقرب ميعاد النهاردة»: the next bookable slots of today, one per service. */
  @Get('today-slots')
  todaySlots(@Res({ passthrough: true }) res: Response, @Query('limit') limit?: string) {
    const n = Number(limit);
    const wanted = Number.isFinite(n) && n > 0 ? Math.floor(n) : 6;
    return this.readThrough(res, `today-slots:${wanted}`, () => this.placeListings.listTodaySlots(wanted));
  }

  /** What a visitor can book at this place, once an admin has linked it to an organisation. */
  @Get('listings/:id/booking')
  listingBooking(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.directory.listingBooking(id);
  }

  @Get('villages')
  villages(@Res({ passthrough: true }) res: Response) {
    return this.readThrough(res, 'villages', () => this.placeListings.listVillages());
  }

  @Get('areas')
  areas(@Res({ passthrough: true }) res: Response) {
    return this.readThrough(res, 'areas', () => this.placeListings.listAreas());
  }

  @Get('doctors')
  @Header('Cache-Control', 'no-store')
  searchDoctors(@Query('q') q?: string, @Query('villageId', new ParseUUIDPipe({ optional: true })) villageId?: string) {
    return this.doctorProfiles.search(q, villageId);
  }

  @Get('doctors/:id')
  @Header('Cache-Control', 'no-store')
  doctorProfile(@Param('id', new ParseUUIDPipe()) id: string) {
    return this.doctorProfiles.detail(id);
  }

  @Get('doctors/:id/portrait')
  async doctorPortrait(@Param('id', new ParseUUIDPipe()) id: string, @Res() res: Response) {
    sendDoctorPortrait(res, await this.doctorProfiles.portrait(id));
  }

  /** Public page of one clinic: what the clinic publishes, its doctors and its bookable services. */
  @Get('clinics/:branchId')
  getClinic(@Param('branchId', new ParseUUIDPipe()) branchId: string) {
    return this.directory.getPublicClinic(branchId);
  }

  /** Every facility with a public page, for the sitemap. */
  @Get('places')
  places(@Res({ passthrough: true }) res: Response) {
    return this.readThrough(res, 'places', () => this.placeListings.listPublicPlaces());
  }

  /** Every doctor with a public page, for the sitemap. Same shape as `places`: a list of ids, nothing a page needs. */
  @Get('doctor-pages')
  doctorPages(@Res({ passthrough: true }) res: Response) {
    return this.readThrough(res, 'doctor-pages', () => this.doctorProfiles.pages());
  }

  /** One photo a facility uploaded for its page. Cached hard: a photo never changes once it is stored. */
  @Get('branches/:branchId/photos/:photoId')
  async photo(
    @Param('branchId', new ParseUUIDPipe()) branchId: string,
    @Param('photoId', new ParseUUIDPipe()) photoId: string,
    @Query('size') size: string | undefined,
    @Res() res: Response,
  ) {
    const photo = await this.facility.readPhoto(branchId, photoId, size === 'thumb' ? 'thumb' : 'full');
    res.setHeader('Content-Type', photo.mimeType);
    res.setHeader('Content-Length', String(photo.data.length));
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    res.setHeader('Content-Disposition', 'inline');
    res.end(photo.data);
  }

  @Get('services/:serviceId')
  getService(@Param('serviceId', new ParseUUIDPipe()) serviceId: string) {
    return this.directory.getPublicService(serviceId);
  }

  @Get('services')
  listServices(
    @Res({ passthrough: true }) res: Response,
    @Query('q') query?: string,
    @Query('villageId', new ParseUUIDPipe({ optional: true })) villageId?: string,
    @Query('category') category?: string,
  ) {
    const search = (query ?? '').trim();
    const key = `services:${villageId ?? ''}:${category ?? ''}:${search}`;
    // Same rule as the listing search: a phrase someone typed is never held in the process.
    return this.readThrough(res, key, () => this.directory.listPublicServices({ query, villageId, category }), { cacheable: !search });
  }
}
