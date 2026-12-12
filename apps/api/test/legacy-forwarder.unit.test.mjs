// Unit tests for the headers the legacy API forwarder passes on.
// Run: node --test apps/api/test/legacy-forwarder.unit.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { forwardedHeaders } from '../dist/common/forwarded-headers.js';

const target = new URL('https://motobas-web.onrender.com');

test('the visitor travels signed, so the site counts the visitor and not the forwarder', () => {
  const headers = forwardedHeaders({ 'x-forwarded-for': '203.0.113.9, 172.70.10.5' }, '203.0.113.9', target, 'a-shared-secret-long-enough');
  assert.equal(headers['x-motobas-client-ip'], '203.0.113.9');
  assert.equal(headers['x-motobas-proxy-secret'], 'a-shared-secret-long-enough');
});

// The chain the forwarder received ends with the forwarder's own peer. Passing it on unchanged would make the site
// pick that entry, and every visitor of the installed app would share one rate-limit bucket.
test('the forwarded chain is the resolved visitor, not the chain that arrived', () => {
  const headers = forwardedHeaders({ 'x-forwarded-for': '203.0.113.9, 172.70.10.5, 10.0.0.7' }, '203.0.113.9', target, 'a-shared-secret-long-enough');
  assert.equal(headers['x-forwarded-for'], '203.0.113.9');
});

test('a signed header that arrived with the request is replaced, never passed on', () => {
  const headers = forwardedHeaders(
    { 'x-motobas-client-ip': '10.9.9.9', 'x-motobas-proxy-secret': 'guess', 'x-forwarded-for': '198.51.100.4' },
    '198.51.100.4',
    target,
    'a-shared-secret-long-enough',
  );
  assert.equal(headers['x-motobas-client-ip'], '198.51.100.4');
  assert.equal(headers['x-motobas-proxy-secret'], 'a-shared-secret-long-enough');
});

test('no signed header is sent when the secret is not configured', () => {
  const headers = forwardedHeaders({ 'x-forwarded-for': '198.51.100.4' }, '198.51.100.4', target, '');
  assert.equal(headers['x-motobas-client-ip'], undefined);
  assert.equal(headers['x-motobas-proxy-secret'], undefined);
});

test('the request points at the merged service and keeps the app’s own headers', () => {
  const headers = forwardedHeaders(
    { host: 'motobas-api.onrender.com', authorization: 'Bearer token', 'content-type': 'application/json', connection: 'keep-alive', 'transfer-encoding': 'chunked' },
    '198.51.100.4',
    target,
    'a-shared-secret-long-enough',
  );
  assert.equal(headers.host, 'motobas-web.onrender.com');
  assert.equal(headers.authorization, 'Bearer token');
  assert.equal(headers['content-type'], 'application/json');
  assert.equal(headers.connection, undefined);
  assert.equal(headers['transfer-encoding'], undefined);
});
