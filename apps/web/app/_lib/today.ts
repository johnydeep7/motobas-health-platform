import { apiBase } from './api-base';

/** One open slot of today, as the API publishes it: a real row from the clinic's own schedule. */
export type TodaySlot = {
  slotId: string;
  startsAt: string;
  remaining: number;
  serviceId: string;
  serviceName: string;
  doctor: string | null;
  branchId: string;
  branchName: string;
  organizationName: string;
  villageNameAr: string;
};

/**
 * «أقرب ميعاد النهاردة»: the earliest open slots of the day, one per service. The API answers with real availability
 * only, so an empty list means the day really has nothing left and the page says that instead of inventing a time.
 */
export async function listTodaySlots(limit = 6): Promise<TodaySlot[]> {
  try {
    const response = await fetch(`${apiBase}/directory/today-slots?limit=${limit}`, { cache: 'no-store' });
    if (!response.ok) return [];
    const data = (await response.json()) as { items?: TodaySlot[] };
    return Array.isArray(data.items) ? data.items : [];
  } catch {
    return [];
  }
}
