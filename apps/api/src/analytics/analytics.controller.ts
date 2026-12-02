import { Body, Controller, Post } from '@nestjs/common';
import { ArrayMaxSize, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { AnalyticsService } from './analytics.service';

const TYPES = ['PAGE_VIEW', 'PROVIDER_VIEW', 'CONTACT_TAP'] as const;
const SOURCES = ['WEBSITE', 'APP'] as const;
const CONTACT_KINDS = ['CALL', 'WHATSAPP', 'DIRECTIONS'] as const;

export class TrackEventDto {
  @IsIn(TYPES as unknown as string[]) type!: (typeof TYPES)[number];
  @IsOptional() @IsIn(SOURCES as unknown as string[]) source?: (typeof SOURCES)[number];
  @IsOptional() @IsUUID() organizationId?: string;
  @IsOptional() @IsUUID() directoryListingId?: string;
  @IsOptional() @IsIn(CONTACT_KINDS as unknown as string[]) contactKind?: (typeof CONTACT_KINDS)[number];
  @IsOptional() @IsString() @MaxLength(200) path?: string;
}

/** Privacy-safe usage counters. No patient identity is accepted or stored. */
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Post('track')
  track(@Body() body: TrackEventDto) { return this.analytics.track(body); }

  /** Batched variant so one page view with several taps stays one request. */
  @Post('track-batch')
  trackBatch(@Body() body: { events?: TrackEventDto[] }) {
    const events = Array.isArray(body?.events) ? body.events.slice(0, 20) : [];
    return this.analytics.trackMany(events);
  }
}
