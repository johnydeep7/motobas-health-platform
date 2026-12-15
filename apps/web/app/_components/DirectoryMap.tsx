'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { fitBox, groupPins, pinPanelNote } from '../_lib/map-pins';
import type { MapPin, MapPlace } from '../_lib/map-pins';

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
  /** The pin whose panel is open, where it sits in the map's pixels, and the pin that opened it so focus can go back. */
  const [active, setActive] = useState<{ pin: MapPin; x: number; y: number } | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const panel = useRef<HTMLDivElement | null>(null);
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
    // A panel pinned to a pixel is only right while the map stands still.
    m.on('move', () => setActive(null));
    return () => { markers.current.forEach((x) => x.remove()); markers.current = []; m.remove(); map.current = null; };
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
        el.dataset.tap = 'panel';
        el.addEventListener('click', (e) => {
          e.preventDefault();
          // Our own panel, not the map library's popup: it is a real control, so it can be reached, closed and tested.
          opener.current = el;
          const point = m.project([pin.longitude, pin.latitude]);
          setActive({ pin, x: point.x, y: point.y });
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

  const close = useCallback(() => {
    setActive(null);
    opener.current?.focus();
  }, []);

  useEffect(() => {
    if (!active) return;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [active, close]);

  // The panel never runs off the frame at a phone's width: the same edge rule the labels follow, sideways and up. A pin
  // near the top gets its panel below it, so the panel is never cut by the map's own edge.
  const width = holder.current?.clientWidth ?? 320;
  const half = Math.min(130, Math.max(0, width / 2 - 8));
  const left = active ? Math.min(Math.max(active.x, half + 8), Math.max(half + 8, width - half - 8)) : 0;
  const below = active ? active.y < 150 : false;
  const top = active ? (below ? active.y + 14 : Math.max(active.y - 10, 8)) : 0;

  return (
    <div className="dir-map-wrap">
      <div className="dir-map" ref={holder} data-dir-map />
      {active && (
        <div
          className={`dir-pin-panel${below ? ' dir-pin-panel-below' : ''}`}
          role="dialog"
          aria-label={`${active.pin.label} - ${active.pin.count} أماكن`}
          tabIndex={-1}
          ref={panel}
          style={{ left, top }}
          data-pin-panel
        >
          <strong>{active.pin.label}</strong>
          {pinPanelNote(active.pin) && <p className="dir-popup-note">{pinPanelNote(active.pin)}</p>}
          <div className="dir-pin-panel-actions">
            <button type="button" className="dir-popup-pick" onClick={() => { setActive(null); pickRef.current?.(active.pin.villageNameAr); }}>شوف أماكن القرية</button>
            <button type="button" className="dir-popup-close" onClick={close} aria-label="إغلاق">إغلاق</button>
          </div>
        </div>
      )}
    </div>
  );
}
