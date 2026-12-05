import { BadRequestException, Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { DirectoryService } from './directory.service';

@Controller('directory')
export class DirectoryController {
  constructor(private readonly directory: DirectoryService) {}

  @Get('services/:serviceId/slots')
  listPublicSlots(@Param('serviceId') serviceId: string, @Query('date') date?: string) {
    if (!date) throw new BadRequestException('date query parameter is required (YYYY-MM-DD)');
    return this.directory.listPublicSlots(serviceId, date);
  }

  @Get('listings')
  listings(@Query('specialty') specialty?: string, @Query('village') village?: string, @Query('kind') kind?: string) {
    return this.directory.listPublicListings({ specialty, village, kind });
  }

  /** What a visitor can book at this place, once an admin has linked it to an organisation. */
  @Get('listings/:id/booking')
  listingBooking(@Param('id', new ParseUUIDPipe()) id: string) { return this.directory.listingBooking(id); }

  @Get('villages')
  villages() { return this.directory.listVillages(); }

  @Get('areas')
  areas() { return this.directory.listAreas(); }

  /** Public page of one clinic: what the clinic publishes, its doctors and its bookable services. */
  @Get('clinics/:branchId')
  getClinic(@Param('branchId', new ParseUUIDPipe()) branchId: string) { return this.directory.getPublicClinic(branchId); }

  @Get('services/:serviceId')
  getService(@Param('serviceId', new ParseUUIDPipe()) serviceId: string) { return this.directory.getPublicService(serviceId); }

  @Get('services')
  listServices(@Query('q') query?: string, @Query('villageId', new ParseUUIDPipe({ optional: true })) villageId?: string, @Query('category') category?: string) {
    return this.directory.listPublicServices({ query, villageId, category });
  }
}
