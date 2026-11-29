import { Module } from '@nestjs/common';
import { BookingController } from './booking.controller';
import { BookingExpiryJob } from './booking-expiry.job';
import { MessagingModule } from '../messaging/messaging.module';
import { PaymentsModule } from '../payments/payments.module';
import { BookingService } from './booking.service';
import { PlatformAdminGuard } from '../platform-admin/platform-admin.guard';
import { SessionAuthGuard } from '../auth/guards/session-auth.guard';
import { OrganizationMembershipGuard } from '../auth/guards/organization-membership.guard';

@Module({ imports: [MessagingModule, PaymentsModule], controllers: [BookingController], providers: [BookingService, BookingExpiryJob, SessionAuthGuard, OrganizationMembershipGuard, PlatformAdminGuard], exports: [BookingService] })
export class BookingModule {}
