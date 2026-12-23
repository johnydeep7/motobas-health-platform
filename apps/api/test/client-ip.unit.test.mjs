// Unit tests for the address a rate limit is counted against.
// Run: node --test apps/api/test/client-ip.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { clientIp, isCloudflareEdge, isPrivateAddress, normalizeAddress } from '../dist/common/client-ip.js';

const req = (headers = {}, ip = undefined) => ({
  get: (name) => headers[name.toLowerCase()],
  ip,
  socket: { remoteAddress: '10.0.0.1' },
});

// What the live deployment leaves behind: the visitor first, then one or more Cloudflare edge addresses appended by
// the proxies in front of the public hostname.
test('the visitor is chosen even with an edge address after it', () => {
  assert.equal(clientIp(req({ 'x-forwarded-for': '203.0.113.9, 172.70.10.5' }, '172.70.10.5')), '203.0.113.9');
});

test('the visitor is chosen when the chain carries several edge addresses', () => {
  assert.equal(clientIp(req({ 'x-forwarded-for': '203.0.113.9, 172.70.10.5, 162.158.1.1' }, '162.158.1.1')), '203.0.113.9');
});

test('an address the caller prepends is ignored, public or private', () => {
  assert.equal(clientIp(req({ 'x-forwarded-for': '10.9.9.9, 203.0.113.9, 172.70.10.5' }, '172.70.10.5')), '203.0.113.9');
  assert.equal(clientIp(req({ 'x-forwarded-for': '198.18.7.7, 203.0.113.9, 172.70.10.5' }, '172.70.10.5')), '203.0.113.9');
});

// A caller that reaches the API from inside the platform's own network (the web server, a health check, this suite)
// has no public address in the chain. The rightmost entry a proxy wrote is still the one counted, so a prepended
// address cannot buy a fresh bucket; falling back to req.ip did, because behind TRUST_PROXY that is the leftmost entry.
test('a private visitor is counted by the entry the proxies wrote, not by a prepended one', () => {
  assert.equal(clientIp(req({ 'x-forwarded-for': '10.5.5.7, 172.70.10.5' }, '10.5.5.7')), '10.5.5.7');
  assert.equal(clientIp(req({ 'x-forwarded-for': '10.9.9.9, 10.5.5.7, 172.70.10.5' }, '10.9.9.9')), '10.5.5.7');
  assert.equal(clientIp(req({ 'x-forwarded-for': '10.9.9.9, 10.5.5.7' }, '10.9.9.9')), '10.5.5.7');
});

test('a chain of edge addresses only falls back to what the platform reports', () => {
  assert.equal(clientIp(req({ 'x-forwarded-for': '172.70.10.5, 162.158.1.1' }, '127.0.0.1')), '127.0.0.1');
  assert.equal(clientIp(req({}, '127.0.0.1')), '127.0.0.1');
});

test('the signed web-proxy address wins over the header chain', () => {
  const previous = process.env.INTERNAL_PROXY_SECRET;
  try {
    process.env.INTERNAL_PROXY_SECRET = 'a-shared-secret-long-enough';
    const signed = req(
      {
        'x-forwarded-for': '172.70.10.5',
        'x-motobas-client-ip': '198.51.100.4',
        'x-motobas-proxy-secret': 'a-shared-secret-long-enough',
      },
      '10.0.0.2',
    );
    assert.equal(clientIp(signed), '198.51.100.4');
    const forged = req({ 'x-motobas-client-ip': '198.51.100.4', 'x-motobas-proxy-secret': 'wrong-secret-value' }, '10.0.0.2');
    assert.equal(clientIp(forged), '10.0.0.2');
  } finally {
    if (previous === undefined) delete process.env.INTERNAL_PROXY_SECRET;
    else process.env.INTERNAL_PROXY_SECRET = previous;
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

test('Cloudflare edge addresses and private addresses are recognised', () => {
  assert.equal(isCloudflareEdge('172.70.10.5'), true);
  assert.equal(isCloudflareEdge('104.16.132.229'), true);
  assert.equal(isCloudflareEdge('162.158.1.1'), true);
  assert.equal(isCloudflareEdge('2606:4700::1'), true);
  assert.equal(isCloudflareEdge('203.0.113.9'), false);
  assert.equal(isCloudflareEdge('2001:db8::1'), false);
  assert.equal(isPrivateAddress('10.1.2.3'), true);
  assert.equal(isPrivateAddress('172.20.0.5'), true);
  assert.equal(isPrivateAddress('203.0.113.9'), false);
});
