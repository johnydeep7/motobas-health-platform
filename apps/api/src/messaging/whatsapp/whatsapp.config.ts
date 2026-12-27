/**
 * The WhatsApp switch, read from the environment once and handed around as plain data.
 *
 * `WHATSAPP_ENABLED` is the only switch that turns the channel on, and it ships as `false`. Off means what it says:
 * the API queues every patient message and touches no network at all, so the owner can see the queue — and the bill it
 * would become — before a number is opened or a card is put on a Meta account.
 *
 * Turning it on is not enough by itself. Meta needs a business phone number id and an access token; an enabled switch
 * with either one missing reads as "enabled but not configured" instead of pretending the channel works, because a
 * silent half-configured channel is how a clinic stops hearing about its bookings.
 */

export interface WhatsAppSettings {
  /** `WHATSAPP_ENABLED=true`. Off by default, and the only thing that permits a call to Meta. */
  enabled: boolean;
  /** The business phone number id from Meta (not the phone number itself). */
  phoneNumberId: string | null;
  /** A permanent System User token with `whatsapp_business_messaging`. Lives in the environment, never in the repo. */
  accessToken: string | null;
  /** Graph API version, e.g. `v23.0`. */
  apiVersion: string;
  /** Where the Graph API lives; separate so a test can point it at a stub. */
  graphBaseUrl: string;
  /** The template language Meta approved the Arabic templates under. */
  templateLanguage: string;
  /** Environment names that are still empty while the switch is on, in the order they should be filled. */
  missing: string[];
  /** On and complete: a message can actually leave the building. */
  ready: boolean;
}

const DEFAULT_API_VERSION = 'v23.0';
const DEFAULT_GRAPH_BASE_URL = 'https://graph.facebook.com';
const DEFAULT_TEMPLATE_LANGUAGE = 'ar';

/** A blank variable is an unset variable: `WHATSAPP_ACCESS_TOKEN=` in a dashboard must not read as a value. */
const clean = (value: string | undefined): string | null => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

export function readWhatsAppSettings(env: NodeJS.ProcessEnv = process.env): WhatsAppSettings {
  const enabled = clean(env.WHATSAPP_ENABLED)?.toLowerCase() === 'true';
  const phoneNumberId = clean(env.WHATSAPP_PHONE_NUMBER_ID);
  const accessToken = clean(env.WHATSAPP_ACCESS_TOKEN);
  const missing: string[] = [];
  if (enabled && !phoneNumberId) missing.push('WHATSAPP_PHONE_NUMBER_ID');
  if (enabled && !accessToken) missing.push('WHATSAPP_ACCESS_TOKEN');
  return {
    enabled,
    phoneNumberId,
    accessToken,
    apiVersion: clean(env.WHATSAPP_API_VERSION) ?? DEFAULT_API_VERSION,
    graphBaseUrl: (clean(env.WHATSAPP_GRAPH_BASE_URL) ?? DEFAULT_GRAPH_BASE_URL).replace(/\/+$/, ''),
    templateLanguage: clean(env.WHATSAPP_TEMPLATE_LANGUAGE) ?? DEFAULT_TEMPLATE_LANGUAGE,
    missing,
    ready: enabled && missing.length === 0,
  };
}

/** What the panel prints for the switch: one line the owner can read without opening a dashboard. */
export function whatsAppStatusLine(settings: WhatsAppSettings): string {
  if (!settings.enabled) return 'واتساب مقفول. الرسايل بتتسجل في الطابور ومفيش أي اتصال بـMeta.';
  if (!settings.ready) return `واتساب مفعّل بس ناقصه: ${settings.missing.join('، ')}. مفيش رسالة هتخرج لحد ما يتظبط.`;
  return 'واتساب مفعّل ومظبوط. رسايل المرضى بتخرج من الرقم المربوط.';
}
