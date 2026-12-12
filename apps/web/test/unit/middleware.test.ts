import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { config, middleware } from '../../middleware';

function run(headers: Record<string, string>, env: { secret?: string } = {}) {
  if (env.secret === undefined) vi.stubEnv('INTERNAL_PROXY_SECRET', '');
  else vi.stubEnv('INTERNAL_PROXY_SECRET', env.secret);
  const request = new NextRequest('https://motobas-web.example/api/v1/directory/listings', { headers });
  const response = middleware(request);
  const overridden = (response.headers.get('x-middleware-override-headers') ?? '')
    .split(',').map((s) => s.trim()).filter(Boolean);
  const forwarded = (name: string) => (overridden.includes(name) ? response.headers.get(`x-middleware-request-${name}`) : undefined);
  return { overridden, forwarded };
}

describe('middleware', () => {
  // The proxies in front of the site append Cloudflare edge addresses after the visitor, so the visitor is the
  // rightmost entry that is not one of them.
  it('passes the visitor address, skipping the edge addresses the proxies appended', () => {
    const { forwarded } = run({ 'x-forwarded-for': '203.0.113.9, 172.70.10.5' }, { secret: 'shared' });
    expect(forwarded('x-motobas-client-ip')).toBe('203.0.113.9');
    expect(forwarded('x-motobas-proxy-secret')).toBe('shared');
  });

  it('skips several appended edge addresses', () => {
    const { forwarded } = run({ 'x-forwarded-for': '203.0.113.9, 172.70.10.5, 162.158.1.1' }, { secret: 'shared' });
    expect(forwarded('x-motobas-client-ip')).toBe('203.0.113.9');
  });

  it('ignores an address the visitor prepended to the header', () => {
    const { forwarded } = run({ 'x-forwarded-for': '10.0.0.1, 198.51.100.7, 203.0.113.9, 172.70.10.5' }, { secret: 'shared' });
    expect(forwarded('x-motobas-client-ip')).toBe('203.0.113.9');
  });

  it('ignores an address the visitor tried to set themselves', () => {
    const { forwarded } = run(
      { 'x-forwarded-for': '203.0.113.9, 172.70.10.5', 'x-motobas-client-ip': '10.0.0.1', 'x-motobas-proxy-secret': 'guess' },
      { secret: 'shared' },
    );
    expect(forwarded('x-motobas-client-ip')).toBe('203.0.113.9');
    expect(forwarded('x-motobas-proxy-secret')).toBe('shared');
  });

  // During the single-service cutover the request arrives through the forwarder that keeps the old API hostname
  // answering. That hop sees the visitor's real chain; this server only sees the forwarder, so a claim it signed with
  // the shared secret is trusted instead of the chain.
  it('trusts an address signed by a hop that holds the shared secret', () => {
    const { forwarded } = run(
      { 'x-forwarded-for': '10.0.0.7', 'x-motobas-client-ip': '203.0.113.44', 'x-motobas-proxy-secret': 'shared' },
      { secret: 'shared' },
    );
    expect(forwarded('x-motobas-client-ip')).toBe('203.0.113.44');
    expect(forwarded('x-motobas-proxy-secret')).toBe('shared');
  });

  it('sets nothing when the shared secret is not configured', () => {
    const { forwarded } = run({ 'x-forwarded-for': '198.51.100.7', 'x-motobas-client-ip': '10.0.0.1' });
    expect(forwarded('x-motobas-client-ip')).toBeUndefined();
    expect(forwarded('x-motobas-proxy-secret')).toBeUndefined();
  });

  it('sets nothing when the chain holds no visitor address', () => {
    expect(run({}, { secret: 'shared' }).forwarded('x-motobas-client-ip')).toBeUndefined();
    expect(run({ 'x-forwarded-for': '172.70.10.5, 162.158.1.1' }, { secret: 'shared' }).forwarded('x-motobas-client-ip')).toBeUndefined();
  });

  it('only runs on the API path', () => {
    expect(config.matcher).toBe('/api/v1/:path*');
  });
});
