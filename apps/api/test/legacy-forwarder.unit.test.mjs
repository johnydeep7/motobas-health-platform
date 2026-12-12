// Unit tests for the headers the legacy API forwarder passes on.
// Run: node --test apps/api/test/legacy-forwarder.unit.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer as createHttpsServer } from 'node:https';
import { request } from 'node:http';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { apiRequestTarget, parseForwardOrigin } from '../dist/common/legacy-forwarder-target.js';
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

const portOf = (server) => server.address().port;
const forwarderPath = fileURLToPath(new URL('../dist/legacy-forwarder.js', import.meta.url));

test('configuration accepts a bare HTTPS origin and rejects all non-origin components', () => {
  assert.equal(parseForwardOrigin('https://example.test:443/').origin, 'https://example.test');
  for (const url of [
    '', 'http://example.test', 'https:///example.test', 'https://example.test/path',
    'https://example.test/?', 'https://example.test/#', 'https://user:password@example.test',
  ]) assert.throws(() => parseForwardOrigin(url), Error, url);
});

test('the request target only accepts API routes and preserves the query', () => {
  assert.equal(apiRequestTarget('/api/v1/directory/listings?q=%2F'), '/api/v1/directory/listings?q=%2F');
  assert.equal(apiRequestTarget('/api/v1/health/'), '/api/v1/health/');
  assert.equal(apiRequestTarget('/api/v1/directory\\listings'), undefined);
});

test('the HTTPS forwarder fixes the origin, rejects invalid targets and redirects, and keeps private fields out of logs', { timeout: 20_000 }, async (t) => {
  const temp = mkdtempSync(join(tmpdir(), 'legacy-forwarder-'));
  t.after(() => rmSync(temp, { recursive: true, force: true }));
  const cert = join(temp, 'cert.pem');
  const key = join(temp, 'key.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1', '-keyout', key, '-out', cert], { stdio: 'pipe' });
  const received = [];
  const upstream = createHttpsServer({ cert: readFileSync(cert), key: readFileSync(key) }, (req, res) => {
    received.push({ path: req.url, host: req.headers.host, forwardingHost: req.headers['x-forwarded-host'], forwarded: req.headers.forwarded });
    switch (req.url?.split('?')[0]) {
      case '/api/v1/directory/fail': return req.socket.destroy();
      case '/api/v1/directory/redirect': res.writeHead(302, { location: 'https://elsewhere.invalid/' }); return res.end();
      default: res.setHeader('location', 'https://elsewhere.invalid/'); res.end('upstream ok');
    }
  });
  upstream.listen(0, '127.0.0.1');
  t.after(() => upstream.close());
  await once(upstream, 'listening');
  const authority = `127.0.0.1:${portOf(upstream)}`;
  const child = spawn(process.execPath, [forwarderPath], {
    env: { ...process.env, PORT: '0', FORWARD_TO: `https://${authority}`, NODE_EXTRA_CA_CERTS: cert, INTERNAL_PROXY_SECRET: 'local-regression-test-only' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const closed = once(child, 'close');
  t.after(async () => { child.kill(); await closed; });
  let log = '';
  child.stderr.on('data', (chunk) => { log += chunk; });
  const port = await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code) => reject(new Error(`Forwarder exited before listening: ${code}`)));
    child.stdout.on('data', (chunk) => {
      log += chunk;
      const match = log.match(/legacy API forwarder on :(\d+)/);
      if (match) resolve(Number(match[1]));
    });
  });
  const call = (path) => new Promise((resolve, reject) => {
    const req = request({ hostname: '127.0.0.1', port, path, headers: {
      'x-forwarded-for': '198.51.100.9', host: 'elsewhere.invalid', 'x-forwarded-host': 'elsewhere.invalid', forwarded: 'host=elsewhere.invalid',
    } }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end();
  });
  for (const path of [
    'https://elsewhere.invalid/api/v1/health', '//elsewhere.invalid/api/v1/health',
    '/api/v1/directory/../health', '/api/v1/directory/./listings', '/api/v1/directory/%2flistings',
    '/api/v1/directory/%2e%2e/health', '/api/v1/directory/%5Clistings', '/admin', '/api/v1/unknown',
  ]) assert.equal((await call(path)).status, 400, path);
  assert.equal(received.length, 0);

  const path = '/api/v1/directory/listings?q=synthetic-private-search';
  const success = await call(path);
  assert.equal(success.status, 200);
  assert.equal(success.body, 'upstream ok');
  assert.equal(success.headers.location, undefined);
  assert.deepEqual(received[0], { path, host: authority, forwardingHost: authority, forwarded: undefined });
  const redirect = await call('/api/v1/directory/redirect');
  assert.equal(redirect.status, 502);
  assert.equal(redirect.headers.location, undefined);
  assert.equal(received.length, 2);
  assert.equal((await call('/api/v1/directory/fail?q=synthetic-private-search')).status, 502);
  child.kill();
  await closed;
  assert.match(log, /upstream status=200/);
  assert.match(log, /upstream request failed/);
  assert.doesNotMatch(log, /[?]|synthetic-private-search|198\.51\.100\.9/);
});
