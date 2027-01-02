'use client';

/**
 * «كارت المرحلة»: the card a clinic reads on the signup page — the stage's name, up to four of the features that are
 * really in it, its price, and one button. It is the same shape as the booking card and the place card on this site:
 * a bordered rounded card, a small eyebrow line, the name in bold, quiet lines under it, and one button that is the only
 * thing to press.
 *
 * There is no percentage on it, and nothing it says is written here: every line comes from the feature list the panel
 * owns, so a stage can never promise a feature the platform does not have.
 */
export type PlanCardStage = {
  key: string;
  nameAr: string;
  /** The price in words, or null while «إظهار الأسعار على الموقع» is off: the API does not send a number it may not show. */
  priceText: string | null;
  /** The same package paid for a year, or null when he has not set a yearly price: the card then prints the monthly one alone. */
  yearlyPriceText?: string | null;
  isTrial?: boolean;
  items: Array<{ key: string; nameAr: string }>;
  /** More features than the card lists: it says «وغيرها» instead of growing without end. */
  hasMoreItems?: boolean;
};

export default function PlanCard({
  stage,
  showPrice = true,
  ctaHref = '#signup',
  ctaLabel = 'ابدأ التسجيل',
}: {
  stage: PlanCardStage;
  /**
   * Whether a price may be printed at all, from the same switch that governs prices on the site. Off is the default,
   * because the owner has kept prices off the site while they are not final: the card then says when the price is
   * decided instead of printing a number nobody agreed to.
   */
  showPrice?: boolean;
  ctaHref?: string;
  ctaLabel?: string;
}) {
  return (
    <article className="plan-card" data-plan-card={stage.key} aria-label={`باقة ${stage.nameAr}`}>
      <p className="plan-card-eyebrow">باقة العيادة</p>
      <h3 className="plan-card-name">{stage.nameAr}</h3>
      <p className="plan-card-price" data-plan-price={showPrice ? 'shown' : 'hidden'}>
        {showPrice && stage.priceText ? stage.priceText : 'السعر بيتحدد بعد التجربة'}
      </p>
      {/* The yearly price is its own line and its own number: it is never the monthly figure times twelve, and a stage with
          no yearly price simply does not have the line. */}
      {showPrice && stage.yearlyPriceText && (
        <p className="plan-card-yearly" data-plan-yearly-price>
          أو {stage.yearlyPriceText}
        </p>
      )}
      {stage.items.length > 0 && (
        <ul className="plan-card-items">
          {stage.items.map((item) => (
            <li key={item.key} data-plan-item={item.key}>
              {item.nameAr}
            </li>
          ))}
          {stage.hasMoreItems && <li data-plan-more>وغيرها…</li>}
        </ul>
      )}
      <a className="btn btn-brand plan-card-cta" href={ctaHref}>
        {ctaLabel}
      </a>
    </article>
  );
}
