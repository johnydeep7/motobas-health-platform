import { Module } from '@nestjs/common';
import { StaffInboxController } from './staff-inbox.controller';
import { StaffInboxService } from './staff-inbox.service';

/** The clinic's in-app notification bell. The outbox dispatcher writes into it; the staff API reads it. */
@Module({ controllers: [StaffInboxController], providers: [StaffInboxService], exports: [StaffInboxService] })
export class StaffInboxModule {}
