import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { config, middleware } from '../../middleware';

function run(headers: Record<string, string>, env: { secret?: string; hops?: string } = {}) {
  if (env.secret === undefined) vi.stubEnv('INTERNAL_PROXY_SECRET', '');
  else vi.stubEnv('INTERNAL_PROXY_SECRET', env.secret);
  vi.stubEnv('CLIENT_IP_HOPS', env.hops ?? '');
  const request = new NextRequest('https://motobas-web.example/api/v1/directory/listings', { headers });
  const response = middleware(request);
  const overridden = (response.headers.get('x-middleware-override-headers') ?? '')
    .split(',').map((s) => s.trim()).filter(Boolean);
  const forwarded = (name: string) => (overridden.includes(name) ? response.headers.get(`x-middleware-request-${name}`) : undefined);
  return { overridden, forwarded };
}

describe('middleware', () => {
  // Cloudflare appends the visitor, Render appends the Cloudflare edge: the visitor is the entry before the edge.
  it('passes the real visitor address, taken from the trusted position in x-forwarded-for', () => {
    const { forwarded } = run({ 'x-forwarded-for': '203.0.113.9, 198.51.100.7' }, { secret: 'shared' });
    expect(forwarded('x-motobas-client-ip')).toBe('203.0.113.9');
  });

  it('ignores an address the visitor prepended to the header', () => {
    const { forwarded } = run({ 'x-forwarded-for': '10.0.0.1, 203.0.113.9, 198.51.100.7' }, { secret: 'shared' });
    expect(forwarded('x-motobas-client-ip')).toBe('203.0.113.9');
  });

  it('follows CLIENT_IP_HOPS when the deployment has a different number of proxies', () => {
    const { forwarded } = run({ 'x-forwarded-for': '10.0.0.1, 203.0.113.9, 198.51.100.7' }, { secret: 'shared', hops: '3' });
    expect(forwarded('x-motobas-client-ip')).toBe('10.0.0.1');
  });

  it('signs the address with the shared secret so the API can trust it', () => {
    const { forwarded } = run({ 'x-forwarded-for': '198.51.100.7' }, { secret: 'shared' });
    expect(forwarded('x-motobas-proxy-secret')).toBe('shared');
  });

  it('ignores an address the visitor tried to set themselves', () => {
    const { forwarded } = run(
      { 'x-forwarded-for': '203.0.113.9, 198.51.100.7', 'x-motobas-client-ip': '10.0.0.1', 'x-motobas-proxy-secret': 'guess' },
      { secret: 'shared' },
    );
    expect(forwarded('x-motobas-client-ip')).toBe('203.0.113.9');
    expect(forwarded('x-motobas-proxy-secret')).toBe('shared');
  });

  it('sets nothing when the shared secret is not configured', () => {
    const { forwarded } = run({ 'x-forwarded-for': '198.51.100.7', 'x-motobas-client-ip': '10.0.0.1' });
    expect(forwarded('x-motobas-client-ip')).toBeUndefined();
    expect(forwarded('x-motobas-proxy-secret')).toBeUndefined();
  });

  it('sets nothing when there is no visitor address to pass along', () => {
    const { forwarded } = run({}, { secret: 'shared' });
    expect(forwarded('x-motobas-client-ip')).toBeUndefined();
  });

  it('only runs on the API path', () => {
    expect(config.matcher).toBe('/api/v1/:path*');
  });
});
