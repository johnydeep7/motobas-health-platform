import { describe, expect, it } from 'vitest';
import { parseCoords } from '../../app/_components/ClinicProfilePanel';

describe('parseCoords', () => {
  it('reads the point out of a Google Maps place link', () => {
    expect(parseCoords('https://www.google.com/maps/@31.2456,30.5234,17z')).toEqual({ lat: 31.2456, lng: 30.5234 });
    expect(parseCoords('https://www.google.com/maps/place/x/data=!4m2!3d31.2456!4d30.5234')).toEqual({ lat: 31.2456, lng: 30.5234 });
  });

  it('reads a query or a plain pair', () => {
    expect(parseCoords('https://maps.google.com/?q=31.2456,30.5234')).toEqual({ lat: 31.2456, lng: 30.5234 });
    expect(parseCoords('https://maps.google.com/?q=31.2456%2C30.5234')).toEqual({ lat: 31.2456, lng: 30.5234 });
    expect(parseCoords('31.2456, 30.5234')).toEqual({ lat: 31.2456, lng: 30.5234 });
  });

  it('reads an OpenStreetMap fragment', () => {
    expect(parseCoords('https://www.openstreetmap.org/#map=17/31.2456/30.5234')).toEqual({ lat: 31.2456, lng: 30.5234 });
  });

  it('keeps a southern or western point negative', () => {
    expect(parseCoords('-33.9249,18.4241')).toEqual({ lat: -33.9249, lng: 18.4241 });
  });

  it('returns null for a link with no point in it', () => {
    expect(parseCoords('https://maps.google.com/?q=مطوبس')).toBeNull();
    expect(parseCoords('')).toBeNull();
  });

  it('rejects a pair that is outside the possible range', () => {
    expect(parseCoords('95.1234,30.5234')).toBeNull();
    expect(parseCoords('31.2456,190.5234')).toBeNull();
  });

  it('does not invent a point from a pair of short numbers', () => {
    expect(parseCoords('31,30')).toBeNull();
  });
});
