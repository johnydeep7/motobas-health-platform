/**
 * How a stored or fetched answer is laid over the sentences the app ships.
 *
 * Only keys the app already knows are taken, and only when the value is a non-empty string: an old cache cannot invent
 * a key, and a blank row in «النصوص» falls back to the shipped sentence instead of rendering an empty label.
 */
export function mergeTexts(base: Record<string, string>, override?: Record<string, string> | null): Record<string, string> {
  const merged: Record<string, string> = { ...base };
  if (!override) return merged;
  for (const [key, value] of Object.entries(override)) {
    if (!Object.prototype.hasOwnProperty.call(base, key)) continue;
    const text = typeof value === 'string' ? value.trim() : '';
    if (text) merged[key] = text;
  }
  return merged;
}
