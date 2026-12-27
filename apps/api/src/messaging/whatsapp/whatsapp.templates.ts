/**
 * The three Arabic templates the platform asks Meta to approve, as plain data.
 *
 * Meta will not deliver a business-initiated message that was not approved first, and it decides the price by the
 * template's category. All three below are **utility**: each one follows something the patient did (booked, is due,
 * is nearly up), which is the cheapest category on the Egypt rate card and the only honest one for a clinic reminder.
 *
 * The body uses Meta's own placeholder syntax `{{1}}`, `{{2}}`… in the order the API fills them, and `params` names
 * what each one carries so the dispatcher, the panel and the approval sheet cannot drift apart. A wording change here
 * is a re-approval in WhatsApp Manager, not a deploy: the body has to be re-submitted and re-approved.
 *
 * Nothing in a template carries a diagnosis, a service price or anything but the clinic, the appointment, the booking
 * reference and — for the queue — how many are ahead. A message that lands on a wrong number tells a stranger nothing.
 */

export type WhatsAppEvent = 'BOOKING_CREATED' | 'BOOKING_CONFIRMED' | 'BOOKING_REMINDER' | 'QUEUE_SOON';

export interface WhatsAppTemplate {
  event: WhatsAppEvent;
  /** The name Meta will know it by. Lower-case, underscores, no spaces. */
  name: string;
  language: string;
  category: 'UTILITY';
  /** The exact body submitted for approval, with Meta's `{{n}}` placeholders. */
  bodyAr: string;
  /** What each placeholder carries, in order. */
  params: string[];
  /** Sample values for the Meta review screen: a reviewer rejects a template with placeholders and no example. */
  samples: string[];
}

export const WHATSAPP_TEMPLATES: Record<WhatsAppEvent, WhatsAppTemplate> = {
  BOOKING_CREATED: {
    event: 'BOOKING_CREATED',
    name: 'booking_received_ar',
    language: 'ar',
    category: 'UTILITY',
    bodyAr: 'استلمنا طلب حجزك في {{1}}. الميعاد المطلوب: {{2}}. رقم الحجز: {{3}}. العيادة هتأكدلك الحجز.',
    params: ['clinic', 'appointment', 'reference'],
    samples: ['عيادة النور', 'الخميس ١ يناير، ٥:٣٠ م', 'MTB-1234567890'],
  },
  BOOKING_CONFIRMED: {
    event: 'BOOKING_CONFIRMED',
    name: 'booking_confirmed_ar',
    language: 'ar',
    category: 'UTILITY',
    bodyAr: 'حجزك في {{1}} اتأكد. الميعاد: {{2}}. رقم الحجز: {{3}}.',
    params: ['clinic', 'appointment', 'reference'],
    samples: ['عيادة النور', 'الخميس ١ يناير، ٥:٣٠ م', 'MTB-1234567890'],
  },
  BOOKING_REMINDER: {
    event: 'BOOKING_REMINDER',
    name: 'booking_reminder_ar',
    language: 'ar',
    category: 'UTILITY',
    bodyAr: 'تذكير بميعادك في {{1}}: {{2}}. رقم الحجز: {{3}}.',
    params: ['clinic', 'appointment', 'reference'],
    samples: ['عيادة النور', 'الخميس ١ يناير، ٥:٣٠ م', 'MTB-1234567890'],
  },
  QUEUE_SOON: {
    event: 'QUEUE_SOON',
    name: 'queue_soon_ar',
    language: 'ar',
    category: 'UTILITY',
    bodyAr: 'دورك قرّب في {{1}}. فاضل {{2}} قبلك. رقم الحجز: {{3}}.',
    params: ['clinic', 'ahead', 'reference'],
    samples: ['عيادة النور', '٣', 'MTB-1234567890'],
  },
};

export const WHATSAPP_TEMPLATE_LIST: WhatsAppTemplate[] = Object.values(WHATSAPP_TEMPLATES);

/** Fills a body for a preview (the panel, the approval sheet). The real send fills it inside the API call. */
export function renderTemplateBody(template: WhatsAppTemplate, values: string[]): string {
  return template.bodyAr.replace(/\{\{(\d+)\}\}/g, (whole, index: string) => values[Number(index) - 1] ?? whole);
}

/** True when the values line up with the placeholders: one value per `{{n}}`, none empty. */
export function templateValuesFit(template: WhatsAppTemplate, values: string[]): boolean {
  if (values.length !== template.params.length) return false;
  if (values.some((v) => !v.trim())) return false;
  const highest = Math.max(...[...template.bodyAr.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1])), 0);
  return highest === values.length;
}
