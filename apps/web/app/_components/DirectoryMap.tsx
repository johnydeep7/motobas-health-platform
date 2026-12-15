'use client';

import { useEffect, useRef } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

/**
 * The places the map can draw: the ones that carry a real coordinate. A place without one is not dropped from the
 * directory, it simply has no pin - the list below the map still holds it.
 */
export type MapPlace = { id: string; nameAr: string; kind: string; villageNameAr: string; latitude: number; longitude: number };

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
    return () => { markers.current.forEach((x) => x.remove()); markers.current = []; m.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const draw = () => {
      markers.current.forEach((x) => x.remove());
      markers.current = [];
      for (const p of places) {
        const el = document.createElement('button');
        el.type = 'button';
        el.className = `dir-pin${picked && p.villageNameAr === picked ? ' dir-pin-picked' : ''}`;
        el.setAttribute('aria-label', `${p.nameAr} - ${p.villageNameAr}`);
        el.innerHTML = `<span class="dir-pin-label"><span class="dir-pin-name"></span></span>`;
        const name = el.querySelector('.dir-pin-name');
        if (name) name.textContent = p.villageNameAr || p.nameAr;
        el.addEventListener('click', (e) => { e.preventDefault(); if (p.villageNameAr) pickRef.current?.(p.villageNameAr); });
        markers.current.push(new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat([p.longitude, p.latitude])
          .addTo(m));
      }
      if (!places.length) return;
      const bounds = new maplibregl.LngLatBounds();
      for (const p of places) bounds.extend([p.longitude, p.latitude]);
      m.fitBounds(bounds, { padding: 48, maxZoom: 13, duration: 0 });
    };
    if (m.loaded()) draw();
    else m.once('load', draw);
  }, [places, picked]);

  return <div className="dir-map" ref={holder} data-dir-map />;
}
