import { Injectable } from '@nestjs/common';
import { readWhatsAppSettings, whatsAppStatusLine, type WhatsAppSettings } from './whatsapp.config';
import {
  WHATSAPP_TEMPLATE_LIST,
  WHATSAPP_TEMPLATES,
  renderTemplateBody,
  type WhatsAppEvent,
  type WhatsAppTemplate,
} from './whatsapp.templates';
import { WhatsAppCloudProvider, type PatientWhatsAppChannel, type WhatsAppMessage } from './whatsapp.provider';

/**
 * «واتساب للمريض»: what the queue asks before it sends, and what the panel shows the owner.
 *
 * Two facts decide everything here, and neither is a guess:
 *
 *  - **The switch.** `WHATSAPP_ENABLED` is off in every deployment until the owner turns it on. Off means the queue
 *    holds the message (the panel calls it «مشتبك») and this class never touches the network.
 *  - **The approved template.** Meta delivers a business-initiated message only if the template behind it was approved.
 *    An event with no template here — a cancellation, say — is not invented on the fly: it keeps using whatever other
 *    channel the platform has, and the panel says which templates are waiting for approval.
 *
 * The words themselves live in `whatsapp.templates.ts`, so a wording change is a table change plus a re-approval, not a
 * change to the queue.
 */

/** What a send needs to know about the booking. Kept small so nothing else about the patient travels. */
export interface WhatsAppBooking {
  publicReference: string;
  patientPhoneSnapshot: string;
  confirmedStartAt: Date | null;
  /** The clinic's name, the way the patient knows it. */
  organizationName: string;
}

const appointmentText = (start: Date): string =>
  new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'full', timeStyle: 'short' }).format(start);

@Injectable()
export class WhatsAppService {
  readonly settings: WhatsAppSettings;
  readonly channel: PatientWhatsAppChannel;

  constructor(settings: WhatsAppSettings = readWhatsAppSettings(), channel?: PatientWhatsAppChannel) {
    this.settings = settings;
    this.channel = channel ?? new WhatsAppCloudProvider(settings);
  }

  /** The switch, and only the switch: what the queue asks before it decides to hold. */
  get enabled(): boolean {
    return this.settings.enabled;
  }

  /** On and configured: the only state in which a message can actually leave. */
  get ready(): boolean {
    return this.settings.ready;
  }

  /** True when this outbox event has an Arabic template to send under. */
  hasTemplate(eventType: string): boolean {
    return eventType in WHATSAPP_TEMPLATES;
  }

  /**
   * The message for one booking event, or null when the event has no approved template.
   * `ahead` is the queue position for `QUEUE_SOON`; it is passed in so this class needs no database.
   */
  messageFor(eventType: string, booking: WhatsAppBooking, ahead?: number): WhatsAppMessage | null {
    if (!this.hasTemplate(eventType)) return null;
    const event = eventType as WhatsAppEvent;
    const template: WhatsAppTemplate = WHATSAPP_TEMPLATES[event];
    const when = booking.confirmedStartAt ? appointmentText(booking.confirmedStartAt) : '';
    const values: Record<string, string> = {
      clinic: booking.organizationName,
      appointment: when,
      reference: booking.publicReference,
      ahead: ahead === undefined ? '' : String(ahead),
    };
    const params = template.params.map((name) => values[name] ?? '');
    // A template with a hole in it is not sent: Meta rejects it, and a half-filled reminder reads worse than none.
    if (params.some((value) => !value.trim())) return null;
    return {
      to: booking.patientPhoneSnapshot,
      template: { name: template.name, language: this.settings.templateLanguage, params },
    };
  }

  /** The panel's copy: the switch, the missing settings, and the templates with their Arabic text. */
  status() {
    return {
      enabled: this.settings.enabled,
      ready: this.settings.ready,
      missing: this.settings.missing,
      note: whatsAppStatusLine(this.settings),
      templates: WHATSAPP_TEMPLATE_LIST.map((t) => ({
        event: t.event,
        name: t.name,
        language: t.language,
        category: t.category,
        bodyAr: t.bodyAr,
        preview: renderTemplateBody(t, t.samples),
      })),
    };
  }
}
