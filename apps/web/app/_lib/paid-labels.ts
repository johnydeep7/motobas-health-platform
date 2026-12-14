/**
 * The only two words a paid position may carry, written once.
 *
 * Every place that shows a paid position reads the label from here, so a label cannot be forgotten in one page while
 * it appears in another: a placement that is not labelled is not a placement, it is concealment, which is what the
 * data protection law of 2020 forbids. The label belongs to the position, never to a claim about quality.
 */
export const PAID_LABEL_FEATURED = 'مميز';
export const PAID_LABEL_AD = 'إعلان';
