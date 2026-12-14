import { apiBase } from '../_lib/api-base';
import { PAID_LABEL_AD } from '../_lib/paid-labels';
import type { PublicAd } from '../_lib/ads';

/**
 * One ad in one fixed space. It only exists when the API sent one, which means the owner's switch is on, the ad is
 * on, and today is inside its dates. The words «إعلان» are on the picture itself, so nobody mistakes it for a result.
 *
 * The picture is one element with its own width and height and a fixed aspect ratio in CSS, so it reserves its space
 * before it loads and never pushes the page around. It loads lazily, because it is never the thing a visitor came for,
 * and it carries the phone-sized copy first so a phone does not download the wide banner.
 */
export default function AdBanner({ ad, space }: { ad: PublicAd; space: 'search' | 'home' }) {
  const wide = ad.width > 0 && ad.height > 0 ? { width: ad.width, height: ad.height } : { width: 1200, height: 300 };
  const srcSet = ad.smallUrl
    ? `${apiBase}${ad.smallUrl} ${ad.smallWidth ?? 640}w, ${apiBase}${ad.imageUrl} ${wide.width}w`
    : undefined;
  return <aside className={`ad-space ad-space-${space}`} aria-label={PAID_LABEL_AD}>
    <a className="ad-link" href={ad.linkUrl} rel="nofollow sponsored noopener" target="_blank">
      <img
        src={`${apiBase}${ad.imageUrl}`}
        srcSet={srcSet}
        sizes="(max-width: 700px) 100vw, 1040px"
        width={wide.width}
        height={wide.height}
        alt={ad.titleAr}
        loading="lazy"
        decoding="async"
      />
      <span className="ad-mark ad-mark-on-image">{PAID_LABEL_AD}</span>
    </a>
  </aside>;
}
