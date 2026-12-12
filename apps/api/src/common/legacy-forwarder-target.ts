/** The upstream is an HTTPS origin supplied by the operator, never a request field. */
export function parseForwardOrigin(configured: string): URL {
  const value = configured.trim();
  const authority = value.startsWith('https://')
    ? value.slice('https://'.length, value.endsWith('/') ? -1 : undefined)
    : '';
  if (!authority || [...authority].some((char) => char.charCodeAt(0) <= 32 || '/\\?#@%'.includes(char))) {
    throw new Error('FORWARD_TO must be an HTTPS origin without credentials, path, query or fragment');
  }
  const url = new URL(`https://${authority}`);
  if (url.protocol !== 'https:' || url.pathname !== '/' || !url.hostname) throw new Error('Invalid FORWARD_TO origin');
  return url;
}

// Top-level Nest controller namespaces under the api/v1 global prefix. IDs and feature keys use unreserved ASCII.
const API_PREFIXES = new Set([
  'analytics', 'announcements', 'auth', 'bookings', 'devices', 'directory', 'health', 'me', 'organizations',
  'payments', 'platform-admin', 'public', 'staff', 'telegram',
]);

export function apiRequestTarget(raw: string): string | undefined {
  const queryAt = raw.indexOf('?');
  const path = queryAt < 0 ? raw : raw.slice(0, queryAt);
  if (!path.startsWith('/api/v1/') || raw.includes('#')) return undefined;
  const segments = path.slice('/api/v1/'.length).split('/');
  if (!API_PREFIXES.has(segments[0])) return undefined;
  for (const [index, segment] of segments.entries()) {
    // Percent escapes are unnecessary in these routes; query values still travel unchanged.
    if (segment === '.' || segment === '..' || (!segment && index !== segments.length - 1)) return undefined;
    for (const char of segment) {
      if (!((char >= 'a' && char <= 'z') || (char >= 'A' && char <= 'Z') || (char >= '0' && char <= '9') || '._~-'.includes(char))) {
        return undefined;
      }
    }
  }
  return raw;
}
