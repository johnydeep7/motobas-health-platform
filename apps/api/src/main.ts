import { ErrorLogFilter } from './common/error-log.filter';
import dotenv from 'dotenv';
dotenv.config({ path: '../../.env' });
import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import express from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import { AppModule } from './app.module';
import { blockedAddresses, isBlockedAddress } from './common/blocked-ips';
import { clientIp } from './common/client-ip';
import { isDoctorProfileUploadPath, isPhotoUploadPath, normalizePath } from './common/request-path';
import { needsCsrfCheck } from './common/public-writes';
import { getRateStore } from './common/rate-limit';
import { recordSecurityEvent } from './common/security-events';
import { startErrorTracking } from './common/sentry';
import { startMemoryWatch } from './common/memory-watch';

/**
 * The path the router will actually act on, from common/request-path: lower case, no repeated slashes, no trailing
 * slash. The rate-limit policy, the CSRF check and the photo body all read the same path, so a caller cannot get an
 * uncounted bucket, or a 3 MB parser on a path with no route, by changing the case of a URL.
 */
async function bootstrap() {
  // Before anything else, so a failure while the app is still starting is reported too. No DSN, no-op.
  startErrorTracking();
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Behind a reverse proxy set TRUST_PROXY (e.g. 1) so req.ip is the real client IP for rate limiting.
  const trustProxy = process.env.TRUST_PROXY;
  if (trustProxy) app.set('trust proxy', /^\d+$/.test(trustProxy) ? Number(trustProxy) : trustProxy === 'true' ? true : trustProxy);
  app.disable('x-powered-by');
  app.setGlobalPrefix('api/v1');
  app.use(cookieParser());
  // A refused address is answered before the body is parsed and before any route runs. The list is empty unless the
  // deployment names addresses in BLOCKED_IPS, so an unset variable changes nothing at all.
  const refused = blockedAddresses();
  if (refused.length) {
    app.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
      const address = clientIp(req);
      if (!isBlockedAddress(address, refused)) return next();
      console.warn(`refused blocked address ${address}: ${req.method} ${String(req.path ?? '')}`);
      return res.status(403).json({ statusCode: 403, message: 'Forbidden', messageAr: 'الوصول مرفوض.' });
    });
  }
  // A facility photo arrives as base64 JSON and is a few hundred kilobytes, so the two real photo routes get a larger
  // parser. Every other route keeps the small default, so an upload can never be used to push a large body at a
  // booking, and a path that only looks like a photo route no longer buys the large parser either.
  //
  // Both parsers are mounted here, not just the large one, so the refusal is a 413 that says what happened. Nest's own
  // parser answers an oversized body with a bare 500, which tells the caller nothing and writes a stack trace for
  // every oversized request a stranger sends. A body that is already parsed is skipped by the framework's parser.
  const photoBody = express.json({ limit: '3mb' });
  const portraitBody = express.json({ limit: '384kb' });
  const smallBody = express.json({ limit: '100kb' });
  app.use((req: any, res: any, next: (error?: unknown) => void) => {
    const path = String(req.path ?? '');
    const parse =
      req.method === 'PATCH' && isDoctorProfileUploadPath(path) ? portraitBody : isPhotoUploadPath(path) ? photoBody : smallBody;
    parse(req, res, (error?: { type?: string }) => {
      if (!error) return next();
      if (error.type === 'entity.too.large') {
        return res
          .status(413)
          .json({ statusCode: 413, message: 'Request body is too large', messageAr: 'البيانات المرسلة أكبر من المسموح.' });
      }
      return next(error);
    });
  });
  const allowedOrigins = (process.env.WEB_ORIGIN ?? 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (allowedOrigins.includes('*')) throw new Error('WEB_ORIGIN must be an explicit origin allow-list when credentials are enabled');
  const rateMultiplier = Math.max(1, Number(process.env.RATE_LIMIT_MULTIPLIER ?? 1) || 1); // test environments only
  // Visitor address: the web proxy forwards it with a shared secret (the API is reached through two load balancers).
  // See common/client-ip.ts for what that means for callers that reach the API directly.
  const rateStore = getRateStore((m) => console.warn(m));
  const csrfDigest = (value: string) => createHash('sha256').update(value).digest();
  app.use(async (req: any, res: any, next: () => void) => {
    if (req.method === 'OPTIONS') return next();
    const path = normalizePath(String(req.path ?? ''));
    const now = Date.now();
    const policy =
      path === '/api/v1/auth/login'
        ? { limit: 8, window: 15 * 60_000 }
        : path === '/api/v1/auth/refresh'
          ? { limit: 30, window: 15 * 60_000 }
          : path === '/api/v1/platform-admin/login'
            ? { limit: 5, window: 15 * 60_000 }
            : path === '/api/v1/platform-admin/login/totp'
              ? { limit: 8, window: 15 * 60_000 }
              : path === '/api/v1/bookings/otp/request'
                ? { limit: 6, window: 15 * 60_000 }
                : path === '/api/v1/bookings/otp/verify'
                  ? { limit: 15, window: 15 * 60_000 }
                  : path === '/api/v1/public/clinic-signup'
                    ? { limit: 4, window: 60 * 60_000 }
                    : // «حساب المريض»: opening an account is a password and a number, so it is counted like the other sign-ups; signing
                      // in is counted like the staff login. Both are free and need no message channel, which is why they are cheap.
                      path === '/api/v1/patient/register'
                      ? { limit: 6, window: 60 * 60_000 }
                      : path === '/api/v1/patient/login'
                        ? { limit: 10, window: 15 * 60_000 }
                        : // The two public forms. A person writes one message; five an hour from one address is already generous, and
                          // a script that ignores that is stored as spam by the service rather than being refused here.
                          path === '/api/v1/public/contact'
                          ? { limit: 5, window: 60 * 60_000 }
                          : path === '/api/v1/public/partner'
                            ? { limit: 5, window: 60 * 60_000 }
                            : // «طلب تحليل»: a patient asks a laboratory for tests. One request is a form somebody filled in;
                              // six an hour from one address is already more than a person needs, and the service refuses a
                              // request that names a test the lab does not offer before any row is written.
                              path === '/api/v1/public/lab-requests'
                              ? { limit: 6, window: 60 * 60_000 }
                              : path === '/api/v1/bookings/challenge'
                                ? { limit: 60, window: 15 * 60_000 }
                                : path === '/api/v1/bookings'
                                  ? { limit: 60, window: 15 * 60_000 }
                                  : path === '/api/v1/analytics/track'
                                    ? { limit: 120, window: 60_000 }
                                    : path === '/api/v1/analytics/track-batch'
                                      ? { limit: 60, window: 60_000 }
                                      : path.startsWith('/api/v1/bookings/manage/')
                                        ? { limit: 20, window: 15 * 60_000 }
                                        : // Public reads: a clinic page makes a handful of these, so the ceiling is high enough for a visitor and low
                                          // enough that one caller cannot sit on the free instance with a loop.
                                          // A patient turns reminders on once or twice per booking; this only stops a script from writing rows.
                                          path.startsWith('/api/v1/public/patient-reminders/')
                                          ? { limit: 30, window: 15 * 60_000 }
                                          : path.startsWith('/api/v1/public/patient-follow-up')
                                            ? { limit: 30, window: 15 * 60_000 }
                                            : // «مرفقات الزيارة» on the patient's side: a handful of reads per visit, each one a
                                              // checked request for a file nobody else may have.
                                              path.startsWith('/api/v1/public/patient-visit-attachments')
                                              ? { limit: 60, window: 15 * 60_000 }
                                              : path.startsWith('/api/v1/directory/')
                                                ? { limit: 240, window: 60_000 }
                                                : // Every page load and every app open asks for the live announcements. One small indexed query, but it is public
                                                  // and unauthenticated, so it gets a ceiling like the other public reads.
                                                  path === '/api/v1/announcements'
                                                  ? { limit: 120, window: 60_000 }
                                                  : null;
    if (policy) {
      const key = `${clientIp(req)}:${path}`;
      const { count, resetInMs } = await rateStore.hit(key, policy.window);
      if (count > policy.limit * rateMultiplier) {
        const retryAfterSeconds = Math.max(1, Math.ceil(resetInMs / 1000));
        const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
        // A refusal is a security signal worth counting: a spike of them is what the watch and the panel alert on.
        recordSecurityEvent('RATE_LIMITED', path, clientIp(req));
        res.setHeader('Retry-After', String(retryAfterSeconds));
        return res.status(429).json({
          statusCode: 429,
          message: 'Too many requests; retry later',
          messageAr: `محاولات كتير في وقت قصير. جرّب تاني بعد ${minutes} دقيقة.`,
          retryAfterSeconds,
        });
      }
    }
    const hasSession = Boolean(req.cookies?.motobas_session);
    const hasAdminSession = Boolean(req.cookies?.motobas_admin_session);
    // Login endpoints carry the password in the body and set fresh cookies, so a stale session cookie (for example a staff session while opening the admin page) must not block them. A patient's own register/login set the same cookies and carry a password too, so they belong to the same group.
    const isLogin =
      path === '/api/v1/auth/login' ||
      path === '/api/v1/platform-admin/login' ||
      path === '/api/v1/patient/login' ||
      path === '/api/v1/patient/register';
    // Which writes the public makes, and whether this browser holds a session at all, are one decision in
    // common/public-writes: public endpoints never read the session cookie, so a staff/admin cookie left in the same
    // browser must not block a patient booking, joining the waiting list or reporting a page view.
    if (needsCsrfCheck({ path, method: req.method, isLogin, hasSession, hasAdminSession })) {
      const origin = req.get('origin');
      if (!origin || !allowedOrigins.includes(origin))
        return res.status(403).json({ statusCode: 403, message: 'Untrusted request origin' });
      const cookieToken = req.cookies?.motobas_csrf as string | undefined;
      const headerToken = req.get('x-csrf-token') as string | undefined;
      if (
        !cookieToken ||
        !headerToken ||
        cookieToken.length !== headerToken.length ||
        cookieToken.length < 32 ||
        !timingSafeEqual(csrfDigest(cookieToken), csrfDigest(headerToken))
      ) {
        return res.status(403).json({ statusCode: 403, message: 'CSRF validation failed' });
      }
    }
    next();
  });
  app.use((req: any, res: any, next: () => void) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    // The API only ever answers with JSON, so it can be locked down harder than the web app.
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    // TLS ends at the proxy in front of the API; this tells browsers to never retry over plain HTTP.
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  });
  app.enableCors({ origin: allowedOrigins, credentials: true });
  app.useGlobalFilters(new ErrorLogFilter());
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  // Render and most hosts inject PORT; API_PORT stays supported for local and Docker runs. In the merged service the
  // supervisor gives the API its own port and sets API_HOST, so the API is only reachable from the site in the same
  // container instead of from anything that can see the container's network (docs/SINGLE-SERVICE.md).
  const port = Number(process.env.PORT ?? process.env.API_PORT ?? 4000);
  // Render stops an instance with SIGTERM. Without a handler the process dies mid-request and writes no coverage,
  // so a test run that stops the API the same way measures nothing: close the server first, then exit.
  app.enableShutdownHooks();
  const host = process.env.API_HOST?.trim();
  if (host) await app.listen(port, host);
  else await app.listen(port);
  // Last, so the first sample is of a serving process rather than a booting one. Off with MEMORY_WATCH=off.
  if (process.env.MEMORY_WATCH !== 'off') startMemoryWatch();
}
void bootstrap();
