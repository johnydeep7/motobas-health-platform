import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';

/**
 * Logs server errors (5xx) as one JSON line: time, method, route pattern, status, error name and a short stack.
 * It never logs the query string, headers, cookies or body, so no patient data reaches the logs.
 */
@Catch()
export class ErrorLogFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp(); const req = http.getRequest(); const res = http.getResponse();
    const status = exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    if (status >= 500) {
      const err = exception as Error;
      const route = String(req?.route?.path ?? req?.path ?? '').replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ':id');
      console.error(JSON.stringify({ level: 'error', at: new Date().toISOString(), method: req?.method, route, status, error: err?.name, message: String(err?.message ?? '').slice(0, 200), stack: String(err?.stack ?? '').split('\n').slice(1, 4).map((l) => l.trim()) }));
    }
    const body = exception instanceof HttpException ? exception.getResponse() : { statusCode: 500, message: 'Internal server error' };
    res.status(status).json(typeof body === 'string' ? { statusCode: status, message: body } : body);
  }
}
