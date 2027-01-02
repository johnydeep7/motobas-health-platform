/**
 * The only two words a paid position may carry, written once.
 *
 * Every place that shows a paid position reads the label from here, so a label cannot be forgotten in one page while
 * it appears in another: a placement that is not labelled is not a placement, it is concealment, which is what the
 * data protection law of 2020 forbids. The label belongs to the position, never to a claim about quality.
 */
export const PAID_LABEL_FEATURED = 'مميز';
export const PAID_LABEL_AD = 'إعلان';

/**
 * Why a paid position is where it is, in one short line under it.
 *
 * A label alone says «this is paid» and leaves the visitor guessing what was bought. The law's requirement is that the
 * paid nature is clear, and a line that says what the placement is answers the question the label raises: a banner was
 * bought as a space, a place was bought as a position in the order. It is written once here for the same reason the
 * labels are: a page cannot quietly drop it.
 */
export const PAID_REASON_FEATURED = 'مكان مدفوع، بيظهر في أول التخصص';
export const PAID_REASON_AD = 'مساحة إعلانية مدفوعة، مش نتيجة بحث';
