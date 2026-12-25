import { errorText, errorTextIsComplete } from '../../../../packages/contracts/src/errors';
import { validationAr } from './validation-ar';

/**
 * The Arabic line for a refusal the API sent.
 *
 * The API answers with a stable code and the values its sentence needs, so the words come from the shared list in
 * packages/contracts and the screen never shows the API's English. The order is: the API's own Arabic when it sent
 * one, the shared list by code, then the older field-rule map, and only then the API's own words, which is the one
 * case where English can still reach a screen until that code is added to the list.
 */
export function serverErrorText(data: unknown, fallback = ''): string {
  const body = (data ?? {}) as { code?: unknown; message?: unknown; messageAr?: unknown } & Record<string, unknown>;
  const own = typeof body.messageAr === 'string' ? body.messageAr.trim() : '';
  if (own) return own;
  const byCode = errorText(typeof body.code === 'string' ? body.code : null, body, 'ar');
  if (byCode && errorTextIsComplete(byCode)) return byCode;
  const raw = typeof body.message === 'string' ? body.message : Array.isArray(body.message) ? String(body.message[0]) : '';
  return validationAr(raw) || fallback;
}
