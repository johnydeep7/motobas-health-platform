import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { sentryRelease } from '../common/sentry';

/**
 * The database check answers or it does not: a health check that waits is worse than one that fails, because the
 * monitor learns nothing and a deploy gate sits on it for minutes. Neon suspends a quiet database, and the first
 * query after a suspend can sit on the wake-up; that wait belongs in a 503, not in the request.
 */
const DEFAULT_DB_CHECK_TIMEOUT_MS = 2500;

/** Read once so a test can shorten it; the shipped value is the two and a half seconds above. */
export function dbCheckTimeoutMs(): number {
  const fromEnv = Number(process.env.HEALTH_DB_TIMEOUT_MS);
  return Number.isFinite(fromEnv) && fromEnv > 0 ? fromEnv : DEFAULT_DB_CHECK_TIMEOUT_MS;
}

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`database check timed out after ${ms}ms`)), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async check() {
    try {
      await withTimeout(this.prisma.$queryRaw`SELECT 1`, dbCheckTimeoutMs());
      // The release is what every error report is tagged with, so the health check is also how a deployment proves
      // which commit is actually serving.
      return { status: 'ok', database: 'reachable', release: sentryRelease(), timestamp: new Date().toISOString() };
    } catch {
      throw new ServiceUnavailableException({ status: 'error', database: 'unreachable' });
    }
  }
}
