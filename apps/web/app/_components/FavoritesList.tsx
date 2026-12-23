'use client';

import { useEffect, useState } from 'react';
import { FAVORITES_EVENT, readFavorites, removeFavorite, type FavoritePlace } from '../_lib/favorites';
import { KIND_AR } from '../_lib/kinds';
import { PlaceName } from '../_lib/place-name';

/**
 * The visitor's own shortlist, drawn from this device only. There is no account behind it, so the page says so once,
 * plainly, instead of pretending the list follows them to another phone.
 */
export default function FavoritesList() {
  const [places, setPlaces] = useState<FavoritePlace[] | null>(null);

  useEffect(() => {
    const sync = () => setPlaces(readFavorites());
    sync();
    window.addEventListener(FAVORITES_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(FAVORITES_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  // Nothing is drawn before the device is read: an empty list on the first paint would flash «مفيش مفضلة» at someone
  // who has ten.
  if (places === null)
    return (
      <p className="note" data-favorites-loading>
        بنقرأ المفضلة من الجهاز…
      </p>
    );

  if (!places.length)
    return (
      <div className="empty-state" data-favorites-empty>
        <h2>مفيش أماكن في المفضلة لسه</h2>
        <p>دوس على القلب في أي مكان في الدليل وهو هيتحفظ هنا، على الجهاز ده، من غير حساب.</p>
        <p>
          <a className="btn btn-brand" href="/directory">
            افتح دليل الأماكن
          </a>
        </p>
      </div>
    );

  return (
    <>
      <p className="note" data-favorites-note>
        المفضلة محفوظة على الجهاز ده بس، ومش مربوطة بحساب. لو مسحت بيانات المتصفح هتتمسح معاها.
      </p>
      <div className="directory-grid">
        {places.map((place) => (
          <article className="result-card" key={place.id} data-favorite-card={place.id}>
            <div>
              <span className="result-type">
                {KIND_AR[place.kind] ?? place.kind} · {place.specialtyAr}
              </span>
              <h2>
                <a className="card-title-link" href={`/directory/place/${place.id}`}>
                  <PlaceName name={place.nameAr} />
                </a>
              </h2>
              <p>{place.villageNameAr}</p>
            </div>
            <div className="result-actions">
              <a className="btn btn-brand" href={`/directory/place/${place.id}`}>
                التفاصيل
              </a>
              <button
                type="button"
                className="btn btn-ghost"
                data-favorite-remove={place.id}
                onClick={() => {
                  removeFavorite(place.id);
                  setPlaces(readFavorites());
                }}
              >
                شيلها من المفضلة
              </button>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
