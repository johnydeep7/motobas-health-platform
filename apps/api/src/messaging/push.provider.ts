import { Injectable, Logger } from '@nestjs/common';

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, string>;
}

/**
 * Push delivery for staff devices. PUSH_PROVIDER = none | console | expo
 *  - expo (default): the free Expo Push Service. Nothing is sent until a phone registers itself by signing in to
 *    the app, so leaving it on costs nothing and a new booking reaches the clinic without the panel being open.
 *  - none: disabled, nothing is sent.
 *  - console: logs (development only).
 *  - expo: Expo Push Service (https://exp.host). Optional EXPO_ACCESS_TOKEN for enhanced security.
 * Push bodies never contain patient names or phone numbers.
 */
@Injectable()
export class PushProvider {
  private readonly logger = new Logger('Push');
  get name(): string {
    return process.env.PUSH_PROVIDER ?? 'expo';
  }
  get enabled(): boolean {
    return this.name !== 'none';
  }

  /** Returns the tokens Expo reported as no longer registered, so callers can delete them. */
  async send(messages: PushMessage[]): Promise<string[]> {
    if (!messages.length || !this.enabled) return [];
    if (this.name === 'console') {
      if (process.env.NODE_ENV === 'production') throw new Error('console push provider is not allowed in production');
      for (const m of messages) this.logger.log(`[console:push] to=${m.to} ${m.title} | ${m.body}`);
      return [];
    }
    if (this.name === 'expo') {
      const dead: string[] = [];
      for (let i = 0; i < messages.length; i += 100) {
        const chunk = messages.slice(i, i + 100);
        const res = await fetch(process.env.EXPO_PUSH_URL ?? 'https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json',
            ...(process.env.EXPO_ACCESS_TOKEN ? { authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` } : {}),
          },
          body: JSON.stringify(
            chunk.map((m) => ({ to: m.to, title: m.title, body: m.body, data: m.data, sound: 'default', channelId: 'default' })),
          ),
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) throw new Error(`expo push responded ${res.status}`);
        const json = (await res.json()) as { data?: Array<{ status: string; details?: { error?: string } }> };
        json.data?.forEach((t, idx) => {
          if (t.status === 'error' && t.details?.error === 'DeviceNotRegistered') dead.push(chunk[idx].to);
        });
      }
      return dead;
    }
    throw new Error(`Unknown PUSH_PROVIDER ${this.name}`);
  }
}
