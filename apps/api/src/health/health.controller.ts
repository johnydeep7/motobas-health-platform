import { Controller, Get, Logger, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { sentryRelease } from '../common/sentry';

/**
 * The database check answers or it does not: a health check that waits is worse than one that fails, because the
 * monitor learns nothing and a deploy gate sits on it for minutes.
 *
 * Two budgets, because "slow" and "gone" are different things. A quiet Neon database suspends, and the first query
 * after that sits on the wake-up - measured at about ten seconds on this deployment. One deadline short enough to be
 * useful would call that waking database unreachable, so the first attempt is short and a second one gets the rest of
 * a budget that still beats the twelve seconds a waking database needs. A database that is really gone fails both and
 * answers 503 inside that budget.
 */
const DEFAULT_FIRST_ATTEMPT_MS = 2500;
const DEFAULT_TOTAL_BUDGET_MS = 12000;

/** Read from the environment so a test can shorten them; the shipped values are the two above. */
export function dbCheckBudgets(): { firstAttemptMs: number; totalBudgetMs: number } {
  const first = Number(process.env.HEALTH_DB_TIMEOUT_MS);
  const total = Number(process.env.HEALTH_DB_TOTAL_MS);
  return {
    firstAttemptMs: Number.isFinite(first) && first > 0 ? first : DEFAULT_FIRST_ATTEMPT_MS,
    totalBudgetMs: Number.isFinite(total) && total > 0 ? total : DEFAULT_TOTAL_BUDGET_MS,
  };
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
  private readonly logger = new Logger(HealthController.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Which attempt answered: the first on an awake database, the second on one that was suspended. */
  private async reachable(): Promise<'first' | 'second'> {
    const { firstAttemptMs, totalBudgetMs } = dbCheckBudgets();
    try {
      await withTimeout(this.prisma.$queryRaw`SELECT 1`, firstAttemptMs);
      return 'first';
    } catch {
      const remaining = totalBudgetMs - firstAttemptMs;
      if (remaining <= 0) throw new Error('no budget left for a second attempt');
      await withTimeout(this.prisma.$queryRaw`SELECT 1`, remaining);
      // One line per cold wake, and the only place that says how often the database was asleep: a first attempt that
      // timed out and a second one that answered is a suspend, not a failure.
      this.logger.warn(
        `database answered on the second attempt after ${firstAttemptMs}ms; it was waking, not gone (budget ${totalBudgetMs}ms)`,
      );
      return 'second';
    }
  }

  @Get()
  async check() {
    try {
      await this.reachable();
      // The release is what every error report is tagged with, so the health check is also how a deployment proves
      // which commit is actually serving.
      return { status: 'ok', database: 'reachable', release: sentryRelease(), timestamp: new Date().toISOString() };
    } catch {
      this.logger.error('database did not answer within the health check budget');
      throw new ServiceUnavailableException({ status: 'error', database: 'unreachable' });
    }
  }
}
