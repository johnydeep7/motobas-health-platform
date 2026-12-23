import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DirectoryMap from '../../app/_components/DirectoryMap';
import type { MapPlace } from '../../app/_lib/map-pins';

// «الخريطة»: one pin per village, drawn as a button that names the village and how many places sit in it, and a panel
// that turns a pin into a filter on the list below. jsdom has no WebGL and no tile server, so the map library is stood
// in for: the stub records what the component asked of it and puts the pin elements in the DOM the way the real one
// does, which is what lets these tests press a pin and read the panel.

const h = vi.hoisted(() => ({
  maps: [] as Array<Record<string, unknown>>,
  markers: [] as Array<Record<string, unknown>>,
  workerUrls: [] as string[],
}));

vi.mock('maplibre-gl', () => {
  class Map {
    container: HTMLElement;
    canvas = document.createElement('canvas');
    handlers: Record<string, Array<() => void>> = {};
    controls: Array<{ control: unknown; at: string }> = [];
    bounds: unknown[] = [];
    constructor(opts: { container: HTMLElement }) {
      this.container = opts.container;
      h.maps.push(this as unknown as Record<string, unknown>);
    }
    addControl(control: unknown, at: string) {
      this.controls.push({ control, at });
    }
    getCanvas() {
      return this.canvas;
    }
    on(event: string, cb: () => void) {
      (this.handlers[event] ??= []).push(cb);
    }
    once(event: string, cb: () => void) {
      (this.handlers[event] ??= []).push(cb);
    }
    off() {}
    remove() {}
    project() {
      return { x: 40, y: 60 };
    }
    fitBounds(box: unknown) {
      this.bounds.push(box);
    }
    loaded() {
      return true;
    }
    getContainer() {
      return this.container;
    }
  }
  class Marker {
    element: HTMLElement;
    lngLat: unknown = null;
    constructor(opts: { element: HTMLElement }) {
      this.element = opts.element;
      h.markers.push(this as unknown as Record<string, unknown>);
    }
    setLngLat(lngLat: unknown) {
      this.lngLat = lngLat;
      return this;
    }
    addTo(map: { getContainer: () => HTMLElement }) {
      map.getContainer().append(this.element);
      return this;
    }
    remove() {
      this.element.remove();
    }
    getElement() {
      return this.element;
    }
  }
  class NavigationControl {
    constructor(public options: unknown) {}
  }
  return { Map, Marker, NavigationControl, setWorkerUrl: (url: string) => h.workerUrls.push(url) };
});

const place = (over: Partial<MapPlace> = {}): MapPlace => ({
  id: 'a',
  nameAr: 'صيدلية النور',
  kind: 'PHARMACY',
  villageNameAr: 'مطوبس',
  latitude: 31.42,
  longitude: 30.98,
  coordinatePrecision: 'exact',
  ...over,
});

const PLACES: MapPlace[] = [
  place(),
  place({
    id: 'b',
    nameAr: 'صيدلية الشفا',
    latitude: 31.44,
    longitude: 31.0,
    coordinatePrecision: 'approximate',
    coordinateBasisAr: 'مركز القرية',
  }),
  place({ id: 'c', nameAr: 'صيدلية الرحمة', villageNameAr: 'الروضة', latitude: 31.25, longitude: 30.75 }),
];

const map = () =>
  h.maps[h.maps.length - 1] as unknown as {
    handlers: Record<string, Array<() => void>>;
    controls: Array<{ at: string }>;
    bounds: unknown[];
    canvas: HTMLElement;
    container: HTMLElement;
  };

const pin = (name: string) => screen.getByRole('button', { name }) as HTMLElement;

afterEach(() => {
  h.maps.length = 0;
  h.markers.length = 0;
  h.workerUrls.length = 0;
});

describe('«الخريطة» - setting the map up', () => {
  it('points the library at the site’s own worker, opens on the country, and keeps the canvas out of a reader’s way', async () => {
    const { container } = render(<DirectoryMap places={PLACES} />);
    await waitFor(() => expect(h.maps).toHaveLength(1));

    expect(h.workerUrls).toEqual(['/maplibre-gl-worker.mjs']);
    const m = map();
    expect(m.container).toBe(container.querySelector('[data-dir-map]'));
    // The canvas is decoration: a reader who is here for the list is not walked through the map.
    expect(m.canvas.getAttribute('aria-hidden')).toBe('true');
    // One control, at the top left, and no compass: the map is not a compass.
    expect(m.controls).toHaveLength(1);
    expect(m.controls[0].at).toBe('top-left');
  });

  it('opens on the pins it was given, not on the whole country', async () => {
    render(<DirectoryMap places={PLACES} />);
    await waitFor(() => expect(h.maps).toHaveLength(1));

    const box = map().bounds[0] as [[number, number], [number, number]];
    expect(box).toHaveLength(2);
    // A pin sits at the middle of its village's places: the south-west corner is the lowest of those middles, the
    // north-east the highest, so one far village cannot zoom the map out until the directory is a smudge.
    expect(box[0][0]).toBeCloseTo(30.75, 5);
    expect(box[0][1]).toBeCloseTo(31.25, 5);
    expect(box[1][0]).toBeCloseTo(30.99, 5);
    expect(box[1][1]).toBeCloseTo(31.43, 5);
  });
});

describe('«الخريطة» - the pins', () => {
  it('draws one pin per village, with the count in Arabic digits and the place named where there is only one', async () => {
    render(<DirectoryMap places={PLACES} />);

    // Two villages, three places: two pins, never three.
    expect(await screen.findByRole('button', { name: 'مطوبس - 2 أماكن' })).toBeInTheDocument();
    expect(pin('صيدلية الرحمة - الروضة')).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(2);

    expect(pin('مطوبس - 2 أماكن').querySelector('.dir-pin-name')).toHaveTextContent('مطوبس · ٢');
    expect(pin('صيدلية الرحمة - الروضة').querySelector('.dir-pin-name')).toHaveTextContent('الروضة · ١');
    // The full name is in the tooltip, so a capped label still says what it is.
    expect(pin('صيدلية الرحمة - الروضة').getAttribute('title')).toBe('صيدلية الرحمة - الروضة');
  });

  it('marks the village the list is filtered to, and only that one', async () => {
    render(<DirectoryMap places={PLACES} picked="الروضة" />);

    expect((await screen.findByRole('button', { name: 'صيدلية الرحمة - الروضة' })).className).toContain('dir-pin-picked');
    expect(pin('مطوبس - 2 أماكن').className).not.toContain('dir-pin-picked');
  });

  it('turns a label that would land on another into a dot, and keeps its name for a reader', async () => {
    render(<DirectoryMap places={PLACES} />);
    await screen.findByRole('button', { name: 'مطوبس - 2 أماكن' });

    // The map's own frame, so a label is not "outside" it before the two are compared with each other.
    const frame = document.querySelector('[data-dir-map]') as HTMLElement;
    frame.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    // Two labels in the same screen space: the second one placed cannot be read, so it becomes a dot.
    const labels = Array.from(document.querySelectorAll('.dir-pin-label')) as HTMLElement[];
    expect(labels).toHaveLength(2);
    labels.forEach((label) => {
      label.getBoundingClientRect = () =>
        ({ left: 10, top: 10, right: 110, bottom: 30, width: 100, height: 20, x: 10, y: 10, toJSON: () => ({}) }) as DOMRect;
    });
    // The map re-runs the declutter whenever it stops moving.
    await act(async () => {
      map().handlers.moveend?.forEach((fn) => fn());
    });

    const dotted = Array.from(document.querySelectorAll('.dir-pin-dot-only'));
    expect(dotted).toHaveLength(1);
    // The dot is still the same button: same name, same tooltip, and it still filters the list.
    expect(dotted[0].getAttribute('aria-label')).toBeTruthy();
  });
});

describe('«الخريطة» - the pin panel', () => {
  it('opens on a pin press, with the village, its count, and how rough its point is', async () => {
    render(<DirectoryMap places={PLACES} />);
    fireEvent.click(await screen.findByRole('button', { name: 'مطوبس - 2 أماكن' }));

    const panel = await screen.findByRole('dialog');
    expect(panel).toHaveAttribute('aria-label', 'مطوبس · ٢ - 2 أماكن');
    expect(panel).toHaveTextContent('مطوبس · ٢');
    // One of the two places sits on an approximate point, and the panel says so in words.
    expect(panel).toHaveTextContent('١ من ٢ أماكن هنا إحداثياتها تقريبية (مركز القرية).');
  });

  it('says nothing about rough points when every place has its own', async () => {
    render(<DirectoryMap places={[place({ id: 'c', nameAr: 'صيدلية الرحمة', villageNameAr: 'الروضة' })]} />);
    fireEvent.click(await screen.findByRole('button', { name: 'صيدلية الرحمة - الروضة' }));

    const panel = await screen.findByRole('dialog');
    expect(panel.querySelector('.dir-popup-note')).toBeNull();
  });

  it('filters the list to the village when «شوف أماكن القرية» is pressed', async () => {
    const onPick = vi.fn();
    render(<DirectoryMap places={PLACES} onPick={onPick} />);
    fireEvent.click(await screen.findByRole('button', { name: 'مطوبس - 2 أماكن' }));

    fireEvent.click(await screen.findByRole('button', { name: 'شوف أماكن القرية' }));

    expect(onPick).toHaveBeenCalledWith('مطوبس');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closes with «إغلاق» and puts the focus back on the pin that opened it', async () => {
    render(<DirectoryMap places={PLACES} />);
    const opener = await screen.findByRole('button', { name: 'مطوبس - 2 أماكن' });
    fireEvent.click(opener);
    await screen.findByRole('dialog');

    fireEvent.click(screen.getByRole('button', { name: 'إغلاق' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(document.activeElement).toBe(opener);
  });

  it('closes with Escape, the keyboard way out', async () => {
    render(<DirectoryMap places={PLACES} />);
    fireEvent.click(await screen.findByRole('button', { name: 'مطوبس - 2 أماكن' }));
    await screen.findByRole('dialog');

    fireEvent.keyDown(document, { key: 'Escape' });

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('closes when the map moves, because a panel pinned to a pixel is no longer on its pin', async () => {
    render(<DirectoryMap places={PLACES} />);
    fireEvent.click(await screen.findByRole('button', { name: 'مطوبس - 2 أماكن' }));
    await screen.findByRole('dialog');

    await act(async () => {
      map().handlers.move?.forEach((fn) => fn());
    });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('redraws when the places change, and leaves nothing behind when the page goes away', async () => {
    const view = render(<DirectoryMap places={PLACES} />);
    await screen.findByRole('button', { name: 'مطوبس - 2 أماكن' });

    view.rerender(<DirectoryMap places={[place({ id: 'c', nameAr: 'صيدلية الرحمة', villageNameAr: 'الروضة' })]} />);
    await waitFor(() => expect(screen.getAllByRole('button')).toHaveLength(1));
    expect(screen.getByRole('button', { name: 'صيدلية الرحمة - الروضة' })).toBeInTheDocument();

    view.unmount();
    expect(document.querySelectorAll('.dir-pin')).toHaveLength(0);
  });
});
