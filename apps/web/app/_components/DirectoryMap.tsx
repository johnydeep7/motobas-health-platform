'use client';

import { useEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { fitBox, groupPins } from '../_lib/map-pins';
import { arabicDigits } from '../_lib/digits';
import type { MapPlace } from '../_lib/map-pins';

/**
 * «الخريطة»: MapLibre GL over OpenFreeMap tiles. No key, no account, no billing, and nothing to configure per deploy.
 * The style's own labels prefer the non-Latin name where a place has one, so Egypt reads in Arabic without the retired
 * RTL plugin. The pins are ours, drawn as Arabic labels rather than bare dots, so the map says where a patient would go.
 */
const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
/**
 * Where the worker comes from. The bundler's own copy is emitted as a module for its own runtime and fails to start as a
 * worker, which leaves the map blank; scripts/copy-maplibre-worker.mjs puts the package's worker in public/ at build
 * time and this points MapLibre at it. Absent the file, MapLibre falls back to its bundled worker.
 */
const WORKER_URL = '/maplibre-gl-worker.mjs';
/** Cairo, until a pin gives the map somewhere better to look. */
const EGYPT_CENTER: [number, number] = [31.2357, 30.0444];

export default function DirectoryMap({ places, picked, onPick }: {
  places: MapPlace[];
  /** The village the list is filtered to, so its pin reads as the chosen one. */
  picked?: string;
  /** A pin press filters the list to that village: the map is a way into the list, not a replacement for it. */
  onPick?: (village: string) => void;
}) {
  const holder = useRef<HTMLDivElement | null>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const markers = useRef<maplibregl.Marker[]>([]);
  const pickRef = useRef(onPick);
  const popup = useRef<maplibregl.Popup | null>(null);
  pickRef.current = onPick;

  useEffect(() => {
    if (!holder.current || map.current) return;
    maplibregl.setWorkerUrl(WORKER_URL);
    const m = new maplibregl.Map({
      container: holder.current,
      style: STYLE_URL,
      center: EGYPT_CENTER,
      zoom: 10,
      attributionControl: { compact: true },
    });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left');
    // The map is decoration for a reader who is here for the list: keep it out of the tab order and out of the way of
    // a screen reader, which reads the same places from the list below.
    m.getCanvas().setAttribute('aria-hidden', 'true');
    map.current = m;
    return () => { markers.current.forEach((x) => x.remove()); markers.current = []; popup.current?.remove(); popup.current = null; m.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const draw = () => {
      markers.current.forEach((x) => x.remove());
      markers.current = [];
      const pins = groupPins(places);
      for (const pin of pins) {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = `dir-pin${picked && pin.villageNameAr === picked ? ' dir-pin-picked' : ''}`;
        el.setAttribute('aria-label', pin.placeName ? `${pin.placeName} - ${pin.villageNameAr}` : `${pin.villageNameAr} - ${pin.count} أماكن`);
        // The full name is in the tooltip and the accessible name; on the map the label is capped so a long bilingual
        // place name cannot sprawl across the map or clip at its edge.
        el.title = pin.placeName ? `${pin.placeName} - ${pin.villageNameAr}` : `${pin.villageNameAr} - ${pin.count} أماكن`;
        el.innerHTML = '<span class="dir-pin-dot" aria-hidden="true"></span><span class="dir-pin-label"><span class="dir-pin-name"></span></span>';
        const name = el.querySelector('.dir-pin-name');
        if (name) name.textContent = pin.label;
        el.dataset.tap = 'popup';
        el.addEventListener('click', (e) => {
          e.preventDefault();
          // What a patient is told before anything else: whether this point is the place or only roughly where it is.
          const note = pin.approximateCount === 0
            ? ''
            : pin.approximateCount === pin.count
              ? `<p class="dir-popup-note">إحداثيات تقريبية: ${pin.approximateBasisAr ?? 'موقع تقريبي'}. الدبوس بيوريك المكان على التقريب، مش باب المكان.</p>`
              : `<p class="dir-popup-note">${arabicDigits(pin.approximateCount)} من ${arabicDigits(pin.count)} أماكن هنا إحداثياتها تقريبية (${pin.approximateBasisAr ?? 'موقع تقريبي'}).</p>`;
          // Built on the tap itself: a popup held in a ref from an earlier render can be gone (or belong to a map
          // that was torn down) by the time a pin is pressed, and then the tap would do nothing at all.
          const box = popup.current ?? new maplibregl.Popup({ closeButton: true, offset: 14, maxWidth: '260px' });
          popup.current = box;
          box.setLngLat([pin.longitude, pin.latitude])
            .setHTML(`<div class="dir-popup"><strong>${pin.label}</strong>${note}<button type="button" class="dir-popup-pick">شوف أماكن القرية</button></div>`)
            .addTo(m);
          box.getElement()?.querySelector('.dir-popup-pick')?.addEventListener('click', () => {
            box.remove();
            pickRef.current?.(pin.villageNameAr);
          });
        });
        markers.current.push(new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat([pin.longitude, pin.latitude])
          .addTo(m));
      }
      const box = fitBox(pins);
      if (box) m.fitBounds(box, { padding: 72, maxZoom: 13, duration: 0 });
      window.requestAnimationFrame(declutter);
    };

    /**
     * Declutter in screen space. Pins are drawn in his priority order, so the first label placed is the one that matters
     * most; any later label that would land on one already placed becomes a dot. The dot is still a button with the
     * village's name in its tooltip and its accessible name, and pressing it still filters the list - nothing is lost,
     * only the text that would have collided. Runs again on every zoom and pan, so the names come back as they separate.
     */
    const declutter = () => {
      const taken: Array<{ l: number; t: number; r: number; b: number }> = [];
      for (const marker of markers.current) {
        const el = marker.getElement();
        el.classList.remove('dir-pin-dot-only');
        const label = el.querySelector('.dir-pin-label');
        if (!label) continue;
        const rect = label.getBoundingClientRect();
        // The map's own edge is an occupied box: a label that would be cut by it is no more use than one that collides,
        // so it becomes a dot and keeps its name in the tooltip.
        const frame = m.getContainer().getBoundingClientRect();
        const outside = rect.left < frame.left || rect.right > frame.right || rect.top < frame.top || rect.bottom > frame.bottom;
        const collides = outside || taken.some((a) => rect.left < a.r && a.l < rect.right && rect.top < a.b && a.t < rect.bottom);
        if (collides) el.classList.add('dir-pin-dot-only');
        else taken.push({ l: rect.left, t: rect.top, r: rect.right, b: rect.bottom });
      }
    };
    m.on('moveend', declutter);
    if (m.loaded()) draw();
    else m.once('load', draw);
    return () => { m.off('moveend', declutter); };
  }, [places, picked]);

  return <div className="dir-map" ref={holder} data-dir-map />;
}
