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
  providers: [TelegramService, MessagingProvider, PushProvider, OtpService, OutboxDispatcher, WhatsAppService],
  exports: [OtpService, MessagingProvider, PushProvider, OutboxDispatcher, WhatsAppService],
})
export class MessagingModule {}
