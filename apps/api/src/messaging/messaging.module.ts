import { Module } from '@nestjs/common';
import { MessagingProvider } from './messaging.provider';
import { OtpController } from './otp.controller';
import { OtpService } from './otp.service';
import { PushProvider } from './push.provider';
import { DevicesController } from './devices.controller';
import { TelegramService } from './telegram.service';
import { TelegramController } from './telegram.controller';
import { OutboxDispatcher } from './outbox.dispatcher';
import { WhatsAppService } from './whatsapp/whatsapp.service';
import { StaffInboxModule } from '../inbox/staff-inbox.module';

@Module({
  imports: [StaffInboxModule],
  controllers: [OtpController, DevicesController, TelegramController],
  providers: [
    TelegramService,
    MessagingProvider,
    PushProvider,
    OtpService,
    OutboxDispatcher,
    // The WhatsApp service builds its own settings and channel from the environment, so it is created by a factory
    // rather than by Nest's constructor injection: its parameters are defaults for a test, not tokens a module provides.
    { provide: WhatsAppService, useFactory: () => new WhatsAppService() },
  ],
  exports: [OtpService, MessagingProvider, PushProvider, OutboxDispatcher, WhatsAppService],
})
export class MessagingModule {}
