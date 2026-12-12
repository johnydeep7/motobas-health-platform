/**
 * The headers a proxied request carries to the service behind the proxy.
 *
 * Used by the legacy API forwarder (src/legacy-forwarder.ts), which keeps the old API hostname answering during the
 * single-service cutover (docs/SINGLE-SERVICE.md). It is a separate module because the forwarder itself starts a
 * server as soon as it is imported, and this is the part worth testing: the visitor's address must travel signed, and
 * nothing that describes the incoming connection may be copied onto the outgoing one.
 */
import type { IncomingHttpHeaders } from 'node:http';

/** Headers that describe one connection and must not be copied to another (RFC 9110, section 7.6.1). */
export const HOP_BY_HOP = new Set([
  'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer',
  'transfer-encoding', 'upgrade', 'host',
]);

export function forwardedHeaders(headers: IncomingHttpHeaders, visitor: string, targetUrl: URL, proxySecret: string): Record<string, string> {
  const outgoing: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers)) {
    const lower = name.toLowerCase();
    if (value === undefined || HOP_BY_HOP.has(lower)) continue;
    // Both are set below, from the address this hop resolved: a caller must not be able to hand one on.
    if (lower === 'x-motobas-client-ip' || lower === 'x-motobas-proxy-secret' || lower === 'forwarded' || lower === 'x-forwarded-host') continue;
    outgoing[name] = Array.isArray(value) ? value.join(', ') : value;
  }
  outgoing.host = targetUrl.host;
  outgoing['x-forwarded-host'] = targetUrl.host;
  // Replaced rather than appended: the chain this process received ends with its own peer, and the service behind
  // would pick that entry as the visitor. The address this hop resolved is the only entry worth passing on.
  outgoing['x-forwarded-for'] = visitor;
  outgoing['x-forwarded-proto'] = 'https';
  if (proxySecret.length >= 16) {
    outgoing['x-motobas-client-ip'] = visitor;
    outgoing['x-motobas-proxy-secret'] = proxySecret;
  }
  return outgoing;
}

/** Preserve API response metadata and cookies, but never relay Location or Refresh. */
export function legacyResponseHeaders(headers: IncomingHttpHeaders): IncomingHttpHeaders {
  const outgoing: IncomingHttpHeaders = {};
  const connection = new Set(headers.connection?.toLowerCase().split(',').map((part) => part.trim()));
  for (const [name, value] of Object.entries(headers)) {
    if (!HOP_BY_HOP.has(name) && !connection.has(name) && name !== 'location' && name !== 'refresh') outgoing[name] = value;
  }
  return outgoing;
}
