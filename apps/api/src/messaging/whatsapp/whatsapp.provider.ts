import type { WhatsAppSettings } from './whatsapp.config';

/**
 * One way to reach a patient on WhatsApp, and one implementation of it (Meta's Cloud API).
 *
 * The rest of the platform talks to the interface, never to Meta: the queue decides *what* to send and the switch
 * decides *whether* anything may be sent, and both can be exercised with a stub that never opens a socket. That is what
 * makes "the switch is off, so nothing leaves" a test rather than a promise.
 */

export interface WhatsAppMessage {
  /** The patient's number as it was stored on the booking (E.164, e.g. `+201234567890`). */
  to: string;
  template: {
    /** The approved template name, e.g. `booking_confirmed_ar`. */
    name: string;
    /** The language code it was approved under (`ar`). */
    language: string;
    /** One value per body placeholder, in order. */
    params: string[];
  };
}

export interface WhatsAppSendResult {
  /** Meta's message id (`wamid.…`), kept so a delivery receipt can be matched later. */
  messageId: string | null;
}

export interface PatientWhatsAppChannel {
  /** True only when the switch is on *and* the credentials are there: the only state that permits a network call. */
  readonly ready: boolean;
  send(message: WhatsAppMessage): Promise<WhatsAppSendResult>;
}

/** A send that failed, with enough for the dispatcher to decide between "retry" and "stop and tell a human". */
export class WhatsAppSendError extends Error {
  constructor(
    readonly code:
      | 'WHATSAPP_NOT_READY'
      | 'WHATSAPP_AUTH'
      | 'WHATSAPP_UNREACHABLE'
      | 'WHATSAPP_TEMPLATE'
      | 'WHATSAPP_RATE_LIMIT'
      | 'WHATSAPP_REJECTED'
      | 'WHATSAPP_NETWORK',
    message: string,
    readonly retryable: boolean,
    readonly status?: number,
    readonly metaCode?: number,
  ) {
    super(message);
    this.name = 'WhatsAppSendError';
  }
}

/** Meta wants digits and a country code, without the plus or any spacing. */
export const toWhatsAppAddress = (phone: string): string => phone.replace(/[^\d]/g, '');

/** Meta's own error codes that mean "this number cannot receive this message", not "try again later". */
const UNREACHABLE_CODES = new Set([131026, 131047, 131030]);
/** The template itself is the problem: not approved, wrong language, or the wrong number of values. */
const TEMPLATE_CODES = new Set([132000, 132001, 132005, 132007, 132012, 132015]);
const RATE_LIMIT_CODES = new Set([4, 80007, 131056, 130429]);

export class WhatsAppCloudProvider implements PatientWhatsAppChannel {
  constructor(
    private readonly settings: WhatsAppSettings,
    /** Injectable so a test can watch every call without a network, and count the ones that never happen. */
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  get ready(): boolean {
    return this.settings.ready;
  }

  /** The exact request, kept apart from the call so a test can read it as data. */
  buildRequest(message: WhatsAppMessage): { url: string; init: RequestInit } {
    const url = `${this.settings.graphBaseUrl}/${this.settings.apiVersion}/${this.settings.phoneNumberId}/messages`;
    const body = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: toWhatsAppAddress(message.to),
      type: 'template',
      template: {
        name: message.template.name,
        language: { code: message.template.language },
        components: [
          {
            type: 'body',
            parameters: message.template.params.map((text) => ({ type: 'text', text })),
          },
        ],
      },
    };
    return {
      url,
      init: {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${this.settings.accessToken ?? ''}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      },
    };
  }

  async send(message: WhatsAppMessage): Promise<WhatsAppSendResult> {
    // The one guard that makes "the switch is off" absolute: no credentials, no request, whatever the caller wants.
    if (!this.settings.ready) {
      throw new WhatsAppSendError('WHATSAPP_NOT_READY', 'WhatsApp is off or not configured', false);
    }
    const { url, init } = this.buildRequest(message);
    let response: Response;
    try {
      response = await this.fetchImpl(url, init);
    } catch (e) {
      throw new WhatsAppSendError('WHATSAPP_NETWORK', `network error: ${(e as Error).message}`, true);
    }

    const payload = (await response.json().catch(() => null)) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string; code?: number; error_subcode?: number };
    } | null;

    if (response.ok) {
      return { messageId: payload?.messages?.[0]?.id ?? null };
    }

    const metaCode = payload?.error?.code;
    const detail = payload?.error?.message ?? `HTTP ${response.status}`;
    if (response.status === 401 || response.status === 403 || metaCode === 190 || metaCode === 200)
      throw new WhatsAppSendError('WHATSAPP_AUTH', detail, false, response.status, metaCode);
    if (metaCode !== undefined && UNREACHABLE_CODES.has(metaCode))
      throw new WhatsAppSendError('WHATSAPP_UNREACHABLE', detail, false, response.status, metaCode);
    if (metaCode !== undefined && TEMPLATE_CODES.has(metaCode))
      throw new WhatsAppSendError('WHATSAPP_TEMPLATE', detail, false, response.status, metaCode);
    if (response.status === 429 || (metaCode !== undefined && RATE_LIMIT_CODES.has(metaCode)))
      throw new WhatsAppSendError('WHATSAPP_RATE_LIMIT', detail, true, response.status, metaCode);
    if (response.status >= 500) throw new WhatsAppSendError('WHATSAPP_NETWORK', detail, true, response.status, metaCode);
    throw new WhatsAppSendError('WHATSAPP_REJECTED', detail, false, response.status, metaCode);
  }
}
