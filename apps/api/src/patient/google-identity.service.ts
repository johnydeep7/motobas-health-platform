import { Injectable, Logger } from '@nestjs/common';

/**
 * The Google account behind an «أكد بجوجل» press, or nothing.
 *
 * Google Identity's button hands the page an ID token: a signed statement that this person is that Google account, with
 * a verified email. Google verifies it for us at `tokeninfo`, which needs no key, no secret and no paid tier — the free
 * part of the stack this project runs on. Two things are checked here that the endpoint alone would not settle: the token
 * was minted for *our* client id, and the email is verified.
 *
 * What it deliberately does not do is pretend this proves a phone number. It does not: a Google account is an email
 * address. The patient service is what decides that a linked Google account may open a file, and only after a clinic has
 * confirmed the number.
 */
@Injectable()
export class GoogleIdentityService {
  private readonly logger = new Logger(GoogleIdentityService.name);

  /** The public client id. Public by design: it is in the page, and it is not a secret. */
  get clientId(): string | null {
    return (process.env.GOOGLE_CLIENT_ID ?? '').trim() || null;
  }

  get enabled(): boolean {
    return this.clientId !== null;
  }

  /**
   * Google's own check of the token, and nothing else. `GOOGLE_TOKENINFO_URL` exists so the integration suite can answer
   * it locally — a test of this file must not depend on Google being reachable or on a real signed token — and it is
   * never set in production, where the default is the only value that makes sense.
   */
  private get endpoint(): string {
    return (process.env.GOOGLE_TOKENINFO_URL ?? '').trim() || 'https://oauth2.googleapis.com/tokeninfo';
  }

  async verify(credential: string): Promise<{ subject: string; email: string } | null> {
    const clientId = this.clientId;
    if (!clientId || !credential) return null;
    try {
      const res = await fetch(`${this.endpoint}?id_token=${encodeURIComponent(credential)}`, {
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return null;
      const body = (await res.json()) as { aud?: string; sub?: string; email?: string; email_verified?: string | boolean };
      if (body.aud !== clientId) {
        this.logger.warn('a Google token arrived for another client id and was refused');
        return null;
      }
      const verified = body.email_verified === true || body.email_verified === 'true';
      if (!body.sub || !body.email || !verified) return null;
      return { subject: body.sub, email: body.email.toLowerCase() };
    } catch (error) {
      this.logger.warn(`Google token check failed: ${(error as Error).message}`);
      return null;
    }
  }
}
