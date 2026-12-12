/**
 * The old API hostname, kept alive as a forwarder during the single-service cutover (docs/SINGLE-SERVICE.md).
 *
 * The installed Android build calls https://motobas-api.onrender.com/api/v1 directly, and that address cannot be moved
 * to the merged service: a Render hostname belongs to the service it was created for. So this process keeps the
 * hostname answering and passes every request to the merged service, which is where the API now lives.
 *
 * It is a transparent proxy, not a redirect. A redirect would make the app re-send the request itself, which is a
 * client-by-client bet on preserving the method, the body and the headers on a 307/308, and it would drop cookies that
 * belong to the old hostname. Piping the request through keeps the app's behaviour identical to today.
 *
 * The one thing it must not lose is who the visitor is. It is now a hop in front of the site, so the site's middleware
 * would otherwise see this process's address and count every visitor into one rate-limit bucket. It resolves the
 * visitor with the same rule the API uses (common/client-ip.ts) and signs the answer with INTERNAL_PROXY_SECRET, which
 * the site's middleware trusts for exactly this reason.
 *
 * Lifetime: until every installed app points at the merged host. It sleeps when it is not called, so it costs no
 * instance hours while idle; see the doc for the retirement step.
 */
import { createServer, request as httpRequest, type IncomingMessage, type ServerResponse } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { clientIp } from './common/client-ip';
import { HOP_BY_HOP, forwardedHeaders } from './common/forwarded-headers';

const target = (process.env.FORWARD_TO ?? '').trim().replace(/\/+$/, '');
const port = Number(process.env.PORT ?? 10000);
const secret = process.env.INTERNAL_PROXY_SECRET ?? '';

function forward(req: IncomingMessage, res: ServerResponse) {
  const targetUrl = new URL(target);
  const visitor = clientIp({
    get: (name: string) => {
      const value = req.headers[name.toLowerCase()];
      return Array.isArray(value) ? value[0] : value;
    },
    socket: req.socket,
  });
  const started = Date.now();
  const send = targetUrl.protocol === 'https:' ? httpsRequest : httpRequest;
  const upstream = send(
    {
      protocol: targetUrl.protocol,
      hostname: targetUrl.hostname,
      port: targetUrl.port || (targetUrl.protocol === 'https:' ? 443 : 80),
      method: req.method,
      path: `${targetUrl.pathname.replace(/\/+$/, '')}${req.url ?? '/'}`,
      headers: forwardedHeaders(req.headers, visitor, targetUrl, secret),
    },
    (answer) => {
      const headers = { ...answer.headers };
      for (const name of Object.keys(headers)) if (HOP_BY_HOP.has(name.toLowerCase())) delete headers[name];
      res.writeHead(answer.statusCode ?? 502, headers);
      answer.pipe(res);
      // Request paths and query strings can contain private data. Keep only status and timing.
      console.log(`legacy API forwarder: upstream status=${answer.statusCode ?? 502} durationMs=${Date.now() - started}`);
    },
  );
  // A visitor of the installed app is waiting on this: give the merged service time to answer, then fail loudly
  // instead of leaving a socket open that nobody will close.
  upstream.setTimeout(75_000, () => upstream.destroy(new Error('upstream timeout')));
  upstream.on('error', () => {
    console.error('legacy API forwarder: upstream request failed');
    if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ statusCode: 502, message: 'Service is starting, retry shortly', messageAr: 'الخدمة بتجهّز، جرّب تاني بعد لحظات.' }));
  });
  req.pipe(upstream);
}

if (!/^https?:\/\/[^/]+/.test(target)) {
  console.error(`FORWARD_TO is not a URL (${target.length === 0 ? 'empty' : target}). Set it to the merged service, for example https://motobas-web.onrender.com.`);
  process.exit(1);
}
if (secret.length < 16) {
  console.error('INTERNAL_PROXY_SECRET is missing or too short: the site would count every app visitor as this forwarder.');
  process.exit(1);
}

const server = createServer((req, res) => {
  // Render's health check, answered here: this process is healthy when it can start, and probing the merged service
  // would report a sleeping site as an unhealthy forwarder.
  if (req.url === '/healthz' || req.url === '/healthz/') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', role: 'legacy-api-forwarder', target }));
    return;
  }
  forward(req, res);
});

server.listen(port, () => {
  const address = server.address();
  console.log(`legacy API forwarder on :${typeof address === 'object' ? address?.port : port} -> ${target}`);
});

const stop = () => {
  console.log('stopping the legacy API forwarder');
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 10_000).unref();
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
