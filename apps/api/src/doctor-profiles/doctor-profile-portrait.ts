import type { Response } from 'express';

export function sendDoctorPortrait(res: Response, photo: { mimeType: string; imageData: Uint8Array }) {
  res.setHeader('Content-Type', photo.mimeType);
  res.setHeader('Content-Length', String(photo.imageData.byteLength));
  // The doctor may replace or remove this picture, or the admin may withdraw the entire profile.
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(photo.imageData);
}
