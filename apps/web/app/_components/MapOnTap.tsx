'use client';

import { useState } from 'react';
import { osmEmbedUrl } from '../_lib/clinic';

/**
 * The OpenStreetMap embed, loaded when the visitor asks for it instead of with the page.
 *
 * The embed brings its own script from openstreetmap.org. Measured on the live clinic page, that one script was 295 KB,
 * more than all of the site's own JavaScript on the page put together, spent on a map that sits below the fold. Until
 * it is asked for, the visitor sees the same box with the address in it and a button; the «افتح الموقع في تطبيق
 * الخرائط» link under it needs no JavaScript, so the address is never out of reach.
 */
export default function MapOnTap({
  latitude,
  longitude,
  name,
  address,
}: {
  latitude: number;
  longitude: number;
  name: string;
  address: string;
}) {
  const [shown, setShown] = useState(false);
  if (shown) {
    return (
      <iframe
        className="clinic-map"
        title={`خريطة ${name}`}
        src={osmEmbedUrl(latitude, longitude)}
        referrerPolicy="no-referrer-when-downgrade"
      />
    );
  }
  return (
    <button type="button" className="clinic-map map-on-tap" onClick={() => setShown(true)} data-map-on-tap>
      <span className="map-on-tap-label">اعرض الخريطة</span>
      <span className="map-on-tap-note">{address}</span>
    </button>
  );
}
