import { cache } from 'react';
import { apiBase } from './api-base';
import { ApiUnavailableError } from './facility-data';

import type { DoctorProfile, DoctorSummary } from './doctor-profile-model';

export const getDoctorProfile = cache(async (id: string): Promise<DoctorProfile | null> => {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return null;
  const path = `/directory/doctors/${encodeURIComponent(id)}`;
  let response: Response;
  try {
    response = await fetch(`${apiBase}${path}`, { cache: 'no-store' });
  } catch {
    throw new ApiUnavailableError(path, null);
  }
  if (response.status === 404) return null;
  if (!response.ok) throw new ApiUnavailableError(path, response.status);
  return response.json() as Promise<DoctorProfile>;
});

export async function findDoctors(q?: string, villageId?: string): Promise<DoctorSummary[]> {
  if (!q?.trim()) return [];
  const params = new URLSearchParams({ q });
  if (villageId) params.set('villageId', villageId);
  try {
    const r = await fetch(`${apiBase}/directory/doctors?${params}`, { cache: 'no-store' });
    if (!r.ok) return [];
    const data = (await r.json()) as { items?: DoctorSummary[] };
    return Array.isArray(data?.items) ? data.items : [];
  } catch {
    return [];
  }
}
