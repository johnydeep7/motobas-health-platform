import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { normalizePhone } from '../booking/phone';
import { RecipientNotReachableError } from './delivery-failure';

/**
 * Thrown when the patient's phone has not been linked to the Telegram bot yet. Not retryable.
 *
 * It is a `RecipientNotReachableError` so a caller handles "this patient cannot be reached" without importing the
 * Telegram implementation: when a second channel is added, it throws its own subclass and the callers do not change.
 */
export class TelegramNotLinkedError extends RecipientNotReachableError {
  constructor() {
    super('telegram', 'Phone is not linked to the Telegram bot');
    this.name = 'TelegramNotLinkedError';
  }
}

interface TgUpdate {
  update_id: number;
  message?: {
    chat: { id: number; type: string };
    from?: { id: number };
    text?: string;
    contact?: { phone_number: string; user_id?: number };
  };
}

const WELCOME = 'أهلاً بك في مطوبس. لربط رقم هاتفك واستلام رموز التحقق وتأكيدات الحجز هنا، اضغط الزر بالأسفل لمشاركة رقمك.';
const SHARE_BUTTON = 'مشاركة رقمي';

@Injectable()
export class TelegramService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('Telegram');
  private polling = false;
  private offset = 0;
  private abort?: AbortController;
  constructor(private readonly prisma: PrismaService) {}

  get token() {
    return process.env.TELEGRAM_BOT_TOKEN;
  }
  get enabled() {
    return !!this.token;
  }
  get botUrl() {
    return process.env.TELEGRAM_BOT_USERNAME ? `https://t.me/${process.env.TELEGRAM_BOT_USERNAME.replace(/^@/, '')}` : null;
  }
  private url(method: string) {
    return `${process.env.TELEGRAM_API_BASE ?? 'https://api.telegram.org'}/bot${this.token}/${method}`;
  }

  private async call(method: string, body: unknown, timeoutMs = 15_000): Promise<any> {
    const res = await fetch(this.url(method), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok || !json.ok) throw new Error(`telegram ${method} failed: ${res.status} ${String(json.description ?? '').slice(0, 120)}`);
    return json.result;
  }

  /** Sends to the chat linked to this phone. Throws TelegramNotLinkedError if there is none. */
  async sendToPhone(phone: string, text: string): Promise<string> {
    if (!this.enabled) throw new Error('TELEGRAM_BOT_TOKEN is not set');
    const link = await this.prisma.telegramLink.findUnique({ where: { phone: normalizePhone(phone) } });
    if (!link) throw new TelegramNotLinkedError();
    try {
      const r = await this.call('sendMessage', { chat_id: link.chatId, text });
      return String(r?.message_id ?? '');
    } catch (e) {
      // Bot blocked or chat deleted: drop the link so the patient is asked to link again.
      if (/403|400/.test((e as Error).message)) {
        await this.prisma.telegramLink.delete({ where: { phone: link.phone } }).catch(() => undefined);
        throw new TelegramNotLinkedError();
      }
      throw e;
    }
  }

  /** Handles one update from either webhook or polling. */
  async handleUpdate(u: TgUpdate): Promise<void> {
    const m = u.message;
    if (!m || m.chat.type !== 'private') return;
    if (m.contact) {
      // Only accept the sender's OWN contact, so nobody can link someone else's number.
      if (!m.from || m.contact.user_id !== m.from.id) {
        await this.reply(m.chat.id, 'يمكن ربط رقمك أنت فقط. استخدم زر مشاركة الرقم.');
        return;
      }
      let phone: string;
      try {
        phone = normalizePhone(m.contact.phone_number);
      } catch {
        await this.reply(m.chat.id, 'رقم غير صالح.');
        return;
      }
      await this.prisma.telegramLink.upsert({
        where: { phone },
        create: { phone, chatId: String(m.chat.id) },
        update: { chatId: String(m.chat.id) },
      });
      await this.call('sendMessage', {
        chat_id: m.chat.id,
        text: 'تم ربط رقمك. سنرسل لك رموز التحقق وتأكيدات الحجز هنا. يمكنك الآن العودة إلى التطبيق.',
        reply_markup: { remove_keyboard: true },
      }).catch(() => undefined);
      return;
    }
    await this.call('sendMessage', {
      chat_id: m.chat.id,
      text: WELCOME,
      reply_markup: { keyboard: [[{ text: SHARE_BUTTON, request_contact: true }]], resize_keyboard: true, one_time_keyboard: true },
    }).catch((e) => this.logger.warn(e.message));
  }
  private reply(chatId: number, text: string) {
    return this.call('sendMessage', { chat_id: chatId, text }).catch((e) => this.logger.warn(e.message));
  }

  onModuleInit() {
    if (this.enabled && process.env.TELEGRAM_POLLING === 'true') {
      this.polling = true;
      void this.pollLoop();
    }
  }
  onModuleDestroy() {
    this.polling = false;
    this.abort?.abort();
  }

  /** Long polling: works behind NAT with no public URL. Use the webhook instead when running several API instances. */
  private async pollLoop() {
    while (this.polling) {
      try {
        this.abort = new AbortController();
        const res = await fetch(this.url('getUpdates'), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ offset: this.offset, timeout: 25, allowed_updates: ['message'] }),
          signal: this.abort.signal,
        });
        const json: any = await res.json();
        if (!json.ok) throw new Error(String(json.description ?? res.status));
        for (const u of json.result as TgUpdate[]) {
          this.offset = u.update_id + 1;
          await this.handleUpdate(u).catch((e) => this.logger.warn(`update failed: ${(e as Error).message}`));
        }
      } catch (e) {
        if (!this.polling) return;
        this.logger.warn(`poll error: ${(e as Error).message}`);
        await new Promise((r) => setTimeout(r, 5000));
      }
    }
  }
}
