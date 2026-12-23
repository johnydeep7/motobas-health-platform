import { Body, Controller, ForbiddenException, Headers, HttpCode, NotFoundException, Post } from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import { TelegramService } from './telegram.service';

@Controller('telegram')
export class TelegramController {
  constructor(private readonly telegram: TelegramService) {}

  /** Telegram webhook. Set with setWebhook + secret_token = TELEGRAM_WEBHOOK_SECRET. Anything without the secret is rejected. */
  @Post('webhook')
  @HttpCode(200)
  async webhook(@Headers('x-telegram-bot-api-secret-token') secret: string | undefined, @Body() update: any) {
    const expected = process.env.TELEGRAM_WEBHOOK_SECRET;
    if (!this.telegram.enabled || !expected) throw new NotFoundException();
    const a = Buffer.from(secret ?? '');
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new ForbiddenException();
    await this.telegram.handleUpdate(update).catch(() => undefined);
    return { ok: true };
  }
}
