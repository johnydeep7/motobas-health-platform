import { Injectable, Logger } from '@nestjs/common';
import { TelegramService } from './telegram.service';

// The failure a caller acts on, declared beside the provider it belongs to. See delivery-failure.ts for why the class
// itself is a module of its own.
export { RecipientNotReachableError } from './delivery-failure';

export type MessageChannel = 'WHATSAPP' | 'SMS';
export interface OutboundMessage {
  to: string;
  text: string;
  channel: MessageChannel;
  kind: 'OTP' | 'NOTIFICATION';
}

/**
 * Pluggable delivery. MESSAGING_PROVIDER = console | webhook | telegram | none
 *  - telegram: free. Sends through your Telegram bot to patients who linked their phone (see docs/TELEGRAM.md)
 *  - console: logs the message (development only, refused in production)
 *  - webhook: POSTs JSON {to,text,channel,kind} to MESSAGING_WEBHOOK_URL with
 *    `Authorization: Bearer MESSAGING_WEBHOOK_SECRET`. Point it at your WhatsApp Cloud API / SMS gateway adapter.
 *  - none: sending fails loudly (OTP requests return 503)
 */
@Injectable()
export class MessagingProvider {
  private readonly logger = new Logger('Messaging');
  constructor(private readonly telegram: TelegramService) {}
  get name(): string {
    return process.env.MESSAGING_PROVIDER ?? (process.env.NODE_ENV === 'production' ? 'none' : 'console');
  }

  /** True when a patient message can actually leave the building on the configured provider. */
  get canDeliver(): boolean {
    const provider = this.name;
    if (provider === 'telegram' || provider === 'webhook') return true;
    return provider === 'console' && process.env.NODE_ENV !== 'production';
  }

  async send(message: OutboundMessage): Promise<void> {
    const provider = this.name;
    if (provider === 'console') {
      if (process.env.NODE_ENV === 'production') throw new Error('console messaging provider is not allowed in production');
      this.logger.log(`[console:${message.kind}] to=${message.to} ${message.text}`);
      return;
    }
    if (provider === 'webhook') {
      const url = process.env.MESSAGING_WEBHOOK_URL;
      if (!url) throw new Error('MESSAGING_WEBHOOK_URL is not set');
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(process.env.MESSAGING_WEBHOOK_SECRET ? { authorization: `Bearer ${process.env.MESSAGING_WEBHOOK_SECRET}` } : {}),
        },
        body: JSON.stringify(message),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`messaging webhook responded ${res.status}`);
      return;
    }
    if (provider === 'telegram') {
      await this.telegram.sendToPhone(message.to, message.text);
      return;
    }
    throw new Error('No messaging provider configured (set MESSAGING_PROVIDER)');
  }
}
