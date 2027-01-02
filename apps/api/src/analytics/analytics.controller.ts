import { Body, Controller, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { ArrayMaxSize, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, ValidateIf } from 'class-validator';
import { clientIp } from '../common/client-ip';
import { AnalyticsService, type Visitor } from './analytics.service';

/**
 * Every counter the site and the app may report. Still counts only: no name, no number, no free text about a person.
 * The last ones are the funnel the owner asked for (a search, a place page, a booking started, a booking confirmed)
 * and `channel` is where the visitor arrived from, so he can see whether WhatsApp groups, Facebook or Google bring
 * the bookings. `detail` carries the announcement id, a step or the words someone searched for.
 */
const TYPES = [
  'PAGE_VIEW',
  'PROVIDER_VIEW',
  'CONTACT_TAP',
  'ANNOUNCEMENT_VIEW',
  'ANNOUNCEMENT_DISMISS',
  'ANNOUNCEMENT_CLICK',
  'INSTALL_TAP',
  'APP_INSTALLED',
  'SAVED_BOOKING_OPEN',
  'SEARCH',
  'PLACE_VIEW',
  'BOOKING_STARTED',
  'BOOKING_CONFIRMED',
] as const;
const SOURCES = ['WEBSITE', 'APP'] as const;
const CONTACT_KINDS = ['CALL', 'WHATSAPP', 'DIRECTIONS'] as const;
/** Where a visit came from. A tagged link (?src=) wins over the referrer, and anything else is OTHER. */
const CHANNELS = ['WHATSAPP', 'FACEBOOK', 'INSTAGRAM', 'TIKTOK', 'GOOGLE', 'DIRECT', 'OTHER'] as const;

export class TrackEventDto {
  @IsIn(TYPES as unknown as string[]) type!: (typeof TYPES)[number];
  @IsOptional() @IsIn(SOURCES as unknown as string[]) source?: (typeof SOURCES)[number];
  @IsOptional() @IsUUID() organizationId?: string;
  @IsOptional() @IsUUID() directoryListingId?: string;
  @IsOptional() @IsIn(CONTACT_KINDS as unknown as string[]) contactKind?: (typeof CONTACT_KINDS)[number];
  @IsOptional() @IsIn(CHANNELS as unknown as string[]) channel?: (typeof CHANNELS)[number];
  @IsOptional() @IsString() @MaxLength(200) path?: string;
  /** Which announcement, install prompt, booking step or search this belongs to. An id, a step name or the words typed. */
  @IsOptional()
  @IsString()
  @MaxLength(80)
  @ValidateIf((o: TrackEventDto) => o.type !== 'SEARCH')
  @Matches(/^[A-Za-z0-9:_.-]{1,80}$/)
  detail?: string;
}

/**
 * Who sent a counter: the address (hashed before it is stored) and the browser or app name. Nothing else from the
 * request is read, so a counter still carries nothing about the person behind it.
 */
function visitorOf(req: Request): Visitor {
  const agent = req.headers['user-agent'];
  return { ip: clientIp(req), userAgent: typeof agent === 'string' ? agent : '' };
}

/** Privacy-safe usage counters. No patient identity is accepted or stored. */
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Post('track')
  track(@Body() body: TrackEventDto, @Req() req: Request) {
    return this.analytics.track(body, visitorOf(req));
  }

  /** Batched variant so one page view with several taps stays one request. */
  @Post('track-batch')
  trackBatch(@Body() body: { events?: TrackEventDto[] }, @Req() req: Request) {
    const events = Array.isArray(body?.events) ? body.events.slice(0, 20) : [];
    return this.analytics.trackMany(events, visitorOf(req));
  }
}
