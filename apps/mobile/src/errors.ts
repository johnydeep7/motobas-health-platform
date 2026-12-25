import { errorText, errorTextIsComplete } from '../../../packages/contracts/src/errors';

/**
 * The Arabic line for a refusal the API sent, on the phone.
 *
 * Same list as the site (packages/contracts/src/errors), so a refusal reads the same words in the app and on the web.
 * The API's own English message is the last resort and only until that code is added to the list.
 */
export function serverErrorText(data: unknown, fallback = ''): string {
  const body = (data ?? {}) as { code?: unknown; message?: unknown; messageAr?: unknown } & Record<string, unknown>;
  const own = typeof body.messageAr === 'string' ? body.messageAr.trim() : '';
  if (own) return own;
  const byCode = errorText(typeof body.code === 'string' ? body.code : null, body, 'ar');
  if (byCode && errorTextIsComplete(byCode)) return byCode;
  return typeof body.message === 'string' && body.message.trim() ? body.message : fallback;
}
