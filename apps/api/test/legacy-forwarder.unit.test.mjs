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

test('forwarding logs omit the request query and visitor address, including on upstream error', { timeout: 15_000 }, async (t) => {
  const { createServer } = await import('node:http');
  const { spawn } = await import('node:child_process');
  const { once } = await import('node:events');
  const upstream = createServer((req, res) => {
    if (req.url?.startsWith('/fail')) return req.socket.destroy();
    res.end(req.url);
  });
  upstream.listen(0, '127.0.0.1');
  t.after(() => upstream.close());
  await once(upstream, 'listening');
  const child = spawn(process.execPath, [new URL('../dist/legacy-forwarder.js', import.meta.url).pathname], {
    env: { ...process.env, PORT: '0', FORWARD_TO: `http://127.0.0.1:${upstream.address().port}`, INTERNAL_PROXY_SECRET: 'local-regression-test-only' },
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
  const visitor = '198.51.100.9';
  const query = 'q=synthetic-private-search';
  const call = (path) => fetch(`http://127.0.0.1:${port}${path}?${query}`, { headers: { 'x-forwarded-for': visitor } });
  assert.equal(await (await call('/search')).text(), `/search?${query}`);
  assert.equal((await call('/fail')).status, 502);
  child.kill();
  await closed;
  assert.match(log, /upstream status=200/);
  assert.match(log, /upstream request failed/);
  assert.doesNotMatch(log, /[?]|synthetic-private-search|198\.51\.100\.9/);
});
