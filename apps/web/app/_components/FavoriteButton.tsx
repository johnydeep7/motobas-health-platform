'use client';

import { useEffect, useState } from 'react';
import { FAVORITES_EVENT, isFavorite, toggleFavorite, type FavoritePlace } from '../_lib/favorites';

/**
 * The heart on a place card. It saves the place on this device only — no account, no request — and it says so in its
 * own label, so nobody thinks the place was saved on a server they can reach from another phone.
 */
export default function FavoriteButton({ place }: { place: Omit<FavoritePlace, 'savedAt'> }) {
  const [saved, setSaved] = useState(false);

  // The list lives outside React, so the button reads it on mount and again whenever any card changes it.
  useEffect(() => {
    const sync = () => setSaved(isFavorite(place.id));
    sync();
    window.addEventListener(FAVORITES_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(FAVORITES_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [place.id]);

  return (
    <button
      type="button"
      className="fav-button"
      data-fav-button={place.id}
      aria-pressed={saved}
      aria-label={saved ? `شيل ${place.nameAr} من المفضلة` : `حط ${place.nameAr} في المفضلة`}
      title={saved ? 'محفوظ في المفضلة على الجهاز ده' : 'حفظ في المفضلة على الجهاز ده'}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setSaved(toggleFavorite(place));
      }}
    >
      <span aria-hidden="true">{saved ? '♥' : '♡'}</span>
      <span className="fav-button-text">{saved ? 'في المفضلة' : 'المفضلة'}</span>
    </button>
  );
}
