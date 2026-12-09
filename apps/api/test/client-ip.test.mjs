// Unit tests for the address a rate limit is counted against.
// Run: node --test apps/api/test/client-ip.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { clientIp, clientIpHops, isCloudflareEdge, normalizeAddress } from '../dist/common/client-ip.js';

const req = (headers = {}, ip = undefined) => ({
  get: (name) => headers[name.toLowerCase()],
  ip,
  socket: { remoteAddress: '10.0.0.1' },
});

// The chain the two public proxies leave behind: Cloudflare appends the visitor, Render appends the Cloudflare edge.
test('the visitor is the entry before the edge address', () => {
  assert.equal(clientIp(req({ 'x-forwarded-for': '203.0.113.9, 172.70.10.5' }, '172.70.10.5')), '203.0.113.9');
});

test('an address the caller prepends is ignored', () => {
  assert.equal(clientIp(req({ 'x-forwarded-for': '10.9.9.9, 203.0.113.9, 172.70.10.5' }, '172.70.10.5')), '203.0.113.9');
});

test('a short chain falls back to what the platform reports, never to a caller-supplied entry', () => {
  assert.equal(clientIp(req({ 'x-forwarded-for': '203.0.113.9' }, '203.0.113.9')), '203.0.113.9');
  assert.equal(clientIp(req({}, '127.0.0.1')), '127.0.0.1');
});

test('the hop count follows CLIENT_IP_HOPS', () => {
  const previous = process.env.CLIENT_IP_HOPS;
  try {
    process.env.CLIENT_IP_HOPS = '3';
    assert.equal(clientIpHops(), 3);
    assert.equal(clientIp(req({ 'x-forwarded-for': '10.9.9.9, 203.0.113.9, 172.70.10.5' }, '172.70.10.5')), '10.9.9.9');
    process.env.CLIENT_IP_HOPS = 'not a number';
    assert.equal(clientIpHops(), 2);
  } finally {
    if (previous === undefined) delete process.env.CLIENT_IP_HOPS; else process.env.CLIENT_IP_HOPS = previous;
  }
});

test('the signed web-proxy address wins over the header chain', () => {
  const previous = process.env.INTERNAL_PROXY_SECRET;
  try {
    process.env.INTERNAL_PROXY_SECRET = 'a-shared-secret-long-enough';
    const signed = req({
      'x-forwarded-for': '172.70.10.5',
      'x-motobas-client-ip': '198.51.100.4',
      'x-motobas-proxy-secret': 'a-shared-secret-long-enough',
    }, '10.0.0.2');
    assert.equal(clientIp(signed), '198.51.100.4');
    const forged = req({ 'x-motobas-client-ip': '198.51.100.4', 'x-motobas-proxy-secret': 'wrong-secret-value' }, '10.0.0.2');
    assert.equal(clientIp(forged), '10.0.0.2');
  } finally {
    if (previous === undefined) delete process.env.INTERNAL_PROXY_SECRET; else process.env.INTERNAL_PROXY_SECRET = previous;
  }
});

test('addresses are normalized, and anything that is not an address is rejected', () => {
  assert.equal(normalizeAddress('203.0.113.9'), '203.0.113.9');
  assert.equal(normalizeAddress(' 203.0.113.9 '), '203.0.113.9');
  assert.equal(normalizeAddress('203.0.113.9:51234'), '203.0.113.9');
  assert.equal(normalizeAddress('::ffff:203.0.113.9'), '203.0.113.9');
  assert.equal(normalizeAddress('[2001:db8::1]'), '2001:db8::1');
  assert.equal(normalizeAddress('999.0.113.9'), undefined);
  assert.equal(normalizeAddress('unknown'), undefined);
  assert.equal(normalizeAddress(''), undefined);
});

test('a Cloudflare edge address is recognised, so a wrong hop count is visible', () => {
  assert.equal(isCloudflareEdge('172.70.10.5'), true);
  assert.equal(isCloudflareEdge('104.16.132.229'), true);
  assert.equal(isCloudflareEdge('203.0.113.9'), false);
  assert.equal(isCloudflareEdge('2001:db8::1'), false);
});
