/**
 * The brand lockup: the mark, the name, and the tagline that belongs to the brand wherever it appears. The mark carries both
 * halves of the product - a calendar for the appointment, a plus for the medicine - and is drawn with currentColor
 * so it works on the teal hero and on a white header without a second file.
 */
export function BrandMark({ size = 34, tone = 'brand' }: { size?: number; tone?: 'brand' | 'light' }) {
  // The mark reads the site's own colours, the same variables the panel writes when the owner picks a brand colour or
  // an accent. The accent plus was painted #F2A93B directly, so it kept the old amber after he changed the accent.
  const bg = tone === 'light' ? '#FFFFFF' : 'var(--brand, #0F6B66)';
  const fg = tone === 'light' ? 'var(--brand, #0F6B66)' : '#FFFFFF';
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" focusable="false">
      <rect x="0" y="0" width="40" height="40" rx="12" fill={bg} />
      <rect x="8.5" y="11" width="23" height="21" rx="5" fill="none" stroke={fg} strokeWidth="2.4" />
      <path d="M8.5 17h23" stroke={fg} strokeWidth="2.4" />
      <path d="M14 8.5v5M26 8.5v5" stroke={fg} strokeWidth="2.4" strokeLinecap="round" />
      <path d="M20 21v7M16.5 24.5h7" stroke="var(--accent, #F2A93B)" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

export const BRAND_NAME = 'ميعاد';
/** The official tagline, under the wordmark everywhere the brand appears as a lockup. One constant, so his wording is one edit. */
export const BRAND_LINE = 'من البيت للعيادة على ميعاد';
/** The longer sentence on the home page only. */
export const BRAND_HERO_LINE = 'احجز ميعادك واوصل في دورك';

export default function BrandLockup({ tone = 'brand', compact = false }: { tone?: 'brand' | 'light'; compact?: boolean }) {
  return (
    <span className={`brand-lockup${tone === 'light' ? ' on-dark' : ''}`}>
      <BrandMark size={compact ? 30 : 38} tone={tone} />
      <span className="brand-words">
        <strong>{BRAND_NAME}</strong>
        {!compact && <small>{BRAND_LINE}</small>}
      </span>
    </span>
  );
}
