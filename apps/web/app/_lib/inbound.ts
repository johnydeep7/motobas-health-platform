/**
 * The two public forms share one vocabulary: the same choices in the page, in the API and in the admin inbox.
 *
 * The values are what the API stores; the labels are what a person reads. Nothing here is invented per page, so a
 * choice added in one place cannot drift out of the others.
 */
export type ContactTopic = 'BOOKING' | 'CLINIC_ACCOUNT' | 'DIRECTORY_DATA' | 'PAYMENT' | 'OTHER';
export type PartnerType = 'CLINIC' | 'LAB' | 'PHARMACY' | 'RADIOLOGY' | 'MARKETING' | 'OTHER';

export const CONTACT_TOPICS: Array<{ value: ContactTopic; label: string }> = [
  { value: 'BOOKING', label: 'مشكلة في حجز' },
  { value: 'CLINIC_ACCOUNT', label: 'حساب عيادة أو معمل' },
  { value: 'DIRECTORY_DATA', label: 'معلومة غلط في الدليل' },
  { value: 'PAYMENT', label: 'دفع أو استرجاع' },
  { value: 'OTHER', label: 'حاجة تانية' },
];

/** Every kind of partner the platform works with, so nobody has to choose "غير ذلك" because their kind is missing. */
export const PARTNER_TYPES: Array<{ value: PartnerType; label: string }> = [
  { value: 'CLINIC', label: 'عيادة' },
  { value: 'LAB', label: 'معمل' },
  { value: 'PHARMACY', label: 'صيدلية' },
  { value: 'RADIOLOGY', label: 'مركز أشعة' },
  { value: 'MARKETING', label: 'شريك تسويقي' },
  { value: 'OTHER', label: 'غير ذلك' },
];

/** The words the panel shows for a partner type, so the inbox list is readable without opening the row. */
export const PARTNER_TYPE_LABEL: Record<PartnerType, string> = Object.fromEntries(
  PARTNER_TYPES.map((t) => [t.value, t.label]),
) as Record<PartnerType, string>;

export const CONTACT_TOPIC_LABEL: Record<ContactTopic, string> = Object.fromEntries(
  CONTACT_TOPICS.map((t) => [t.value, t.label]),
) as Record<ContactTopic, string>;

/** An Egyptian mobile as people write it, or an international number with a country code. */
export const PHONE_PATTERN = /^(?:\+?[0-9]{8,15}|0[0-9]{9,10})$/;

/** What a person can type: Arabic or Latin letters, digits, and the punctuation a phone number or a place name uses. */
export function cleanPhone(value: string): string {
  return value.replace(/[\s()-]/g, '');
}
