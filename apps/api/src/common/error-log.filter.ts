import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import { captureServerError } from './sentry';

/**
 * Logs server errors (5xx) as one JSON line: time, method, route pattern, status, error name and a short stack.
 * It never logs the query string, headers, cookies or body, so no patient data reaches the logs.
 *
 * The same 5xx is also reported to the error tracker with the route and the release, which is what makes a failure
 * that only happens on the live site findable after the fact. 4xx are logged nowhere: they are the API answering a
 * caller, not the platform breaking.
 */
@Catch()
export class ErrorLogFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const req = http.getRequest();
    const res = http.getResponse();
    const status = exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    if (status >= 500) {
      const err = exception as Error;
      const route = String(req?.route?.path ?? req?.path ?? '').replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ':id');
      console.error(
        JSON.stringify({
          level: 'error',
          at: new Date().toISOString(),
          method: req?.method,
          route,
          status,
          error: err?.name,
          message: String(err?.message ?? '').slice(0, 200),
          stack: String(err?.stack ?? '')
            .split('\n')
            .slice(1, 4)
            .map((l) => l.trim()),
        }),
      );
      captureServerError(exception, { route, method: String(req?.method ?? ''), status });
    }
    const body = exception instanceof HttpException ? exception.getResponse() : { statusCode: 500, message: 'Internal server error' };
    // A coded refusal arrives as an object, and an object used to pass through as it was: that dropped the statusCode
    // every existing client and the contract collection read. The status is put back in front of whatever the refusal
    // carries, so a body is { statusCode, code, message, … } and nothing that read the old shape breaks.
    res.status(status).json(typeof body === 'string' ? { statusCode: status, message: body } : { statusCode: status, ...(body as object) });
  }
}
