import { BrandMark, BRAND_NAME, BRAND_LINE } from './BrandLockup';

/**
 * The brand's own head over every login and signup screen: the mark, the name and the one-line tagline on the teal
 * gradient, then a wave that hands the eye to the card. The wave is an SVG path filled with the page colour, so it is
 * the same soft edge at 320 and at 1280 and costs one path, not a picture.
 */
export default function LoginHero({
  title,
  intro,
  checking,
  className,
}: {
  title: string;
  intro?: string;
  checking?: boolean;
  className?: string;
}) {
  return (
    <header className={className ? `login-hero ${className}` : 'login-hero'}>
      <div className="login-hero-in">
        <span className="login-brand">
          <BrandMark size={38} tone="light" />
          <span className="login-brand-words">
            <strong>{BRAND_NAME}</strong>
            <small>{BRAND_LINE}</small>
          </span>
        </span>
        <h1 className="login-title">{title}</h1>
        {intro && <p className="login-intro">{intro}</p>}
        {checking && (
          <p className="login-intro login-checking" role="status">
            لحظة، بنشوف لو إنت داخل بالفعل...
          </p>
        )}
      </div>
      <svg className="login-wave" viewBox="0 0 1440 48" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        <path d="M0 30c180-22 360 18 540 12S900 4 1080 14s240 20 360 8v26H0Z" />
      </svg>
    </header>
  );
}
