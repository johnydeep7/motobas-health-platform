'use client';

import { useState } from 'react';
import { PAID_LABEL_AD, PAID_REASON_AD } from '../_lib/paid-labels';
import type { PublicAd } from '../_lib/ads';

/**
 * One ad in one fixed space. It only exists when the API sent one, which means the owner's switch is on, the ad is
 * on, and today is inside its dates. The words «إعلان» are on the picture itself, so nobody mistakes it for a result.
 *
 * The picture is one element with its own width and height and a fixed aspect ratio in CSS, so it reserves its space
 * before it loads and never pushes the page around. It loads lazily, because it is never the thing a visitor came for,
 * and it carries the phone-sized copy first so a phone does not download the wide banner.
 *
 * The address is the site's own `/api/v1`, which next.config.ts forwards to the API. This component is drawn on the
 * server, where the API's base is its loopback port, and a picture addressed that way is fetched by the visitor's phone
 * from the visitor's own machine: on 20 December 2026 a banner uploaded in the panel reached the page with
 * `http://127.0.0.1:4000/...` and drew nothing. Every other browser call on the site already goes through this same
 * same-origin path, which is what keeps the cookie first-party.
 *
 * A space with nothing in it draws nothing. A record with no picture or no link, and a picture that fails to load,
 * used to leave a grey frame with a broken image and a default blue link on the page; the frame now disappears
 * instead, so an empty paid space costs the page no space at all.
 */
export default function AdBanner({ ad, space }: { ad: PublicAd; space: 'search' | 'home' }) {
  const [broken, setBroken] = useState(false);
  if (broken || !ad.imageUrl || !ad.linkUrl) return null;
  const wide = ad.width > 0 && ad.height > 0 ? { width: ad.width, height: ad.height } : { width: 1200, height: 300 };
  const imageUrl = `/api/v1${ad.imageUrl}`;
  const srcSet = ad.smallUrl ? `/api/v1${ad.smallUrl} ${ad.smallWidth ?? 640}w, ${imageUrl} ${wide.width}w` : undefined;
  return (
    <aside className={`ad-space ad-space-${space}`} aria-label={PAID_LABEL_AD}>
      <a className="ad-link" href={ad.linkUrl} rel="nofollow sponsored noopener" target="_blank">
        <img
          src={imageUrl}
          srcSet={srcSet}
          sizes="(max-width: 700px) 100vw, 1040px"
          width={wide.width}
          height={wide.height}
          alt={ad.titleAr}
          loading="lazy"
          decoding="async"
          onError={() => setBroken(true)}
        />
        <span className="ad-mark ad-mark-on-image">{PAID_LABEL_AD}</span>
      </a>
      {/* The label says it was paid for; this says what was bought, so nobody reads a banner as a search result. */}
      <p className="paid-reason" data-paid-reason>
        {PAID_REASON_AD}
      </p>
    </aside>
  );
}
