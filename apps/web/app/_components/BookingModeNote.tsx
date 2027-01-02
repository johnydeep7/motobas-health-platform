import { textReader, type SiteTexts } from '../_lib/texts';

/**
 * «إزاي الميعاد بيتأكد»: the one thing a patient needs to know before choosing a time.
 *
 * Two modes, two words, and neither is a warning: a clinic that reviews its requests is running its day normally, and a
 * badge that shouts would punish it for a decision the platform offers. The words come from «النصوص» so the owner can
 * reword them; the mode itself comes from the place's own data, never from a hardcoded sentence, because a clinic can
 * switch between the two at any time and a promise written into the page would then be a lie.
 */
export const BOOKING_MODE_TEXT = {
  DIRECT: 'ميعاد مؤكد على طول',
  REQUEST: 'العيادة بتأكد الطلب',
} as const;

export default function BookingModeNote({
  mode,
  texts,
  className = '',
}: {
  mode: string | null | undefined;
  texts?: SiteTexts;
  className?: string;
}) {
  const t = textReader(texts ?? {});
  // A pharmacy or a lab has no booking mode at all: it gets no badge, because there is nothing to promise.
  if (mode !== 'DIRECT' && mode !== 'REQUEST') return null;
  const direct = mode === 'DIRECT';
  const label = direct ? t('book.mode.badge.direct') : t('book.mode.badge.request');
  return (
    <span className={`book-mode ${direct ? 'is-direct' : 'is-request'} ${className}`.trim()} data-book-mode={direct ? 'DIRECT' : 'REQUEST'}>
      {label}
    </span>
  );
}
