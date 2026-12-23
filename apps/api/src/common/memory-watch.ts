import { Logger } from '@nestjs/common';
import { systemMemory, type SystemMemory } from './system-memory';

/**
 * One line in the log when the container's memory jumps, so the next step is caught with its numbers instead of
 * being reconstructed afterwards from a total that has already moved on.
 *
 * Why a watchdog at all: on 15 December 2026 the free instance was killed at 05:21 for using more than 512 MB. The
 * only reading available is a total that answers "how much", never "what", and by the time anyone polls it the step
 * that caused it is over. A step of tens of megabytes that leaves the JS heap flat is native memory, and the only
 * way to name it is to record the split at the moment it happens.
 *
 * Cost: three small file reads and one process.memoryUsage() every interval, and nothing else. A line is written only
 * when the total GREW by more than JUMP_MB since the last look, or when it is above the alert threshold, so an
 * ordinary day writes nothing at all.
 */
export interface MemoryWatchOptions {
  /** How often to look. */
  everyMs?: number;
  /** A change at least this large is worth a line. */
  jumpMb?: number;
  /** Above this total, every sample is worth a line. */
  alertMb?: number;
}

const DEFAULTS = { everyMs: 30_000, jumpMb: 25, alertMb: 440 };

export function startMemoryWatch(
  logger: Logger = new Logger('MemoryWatch'),
  options: MemoryWatchOptions = {},
  read: () => SystemMemory = systemMemory,
): () => void {
  // The floor applies to the environment variable, not to a caller that passes an interval on purpose (a test).
  const everyMs = options.everyMs ?? Math.max(5_000, Number(process.env.MEMORY_WATCH_INTERVAL_MS) || DEFAULTS.everyMs);
  const jumpMb = options.jumpMb ?? (Number(process.env.MEMORY_WATCH_JUMP_MB) || DEFAULTS.jumpMb);
  const alertMb = options.alertMb ?? (Number(process.env.MEMORY_WATCH_ALERT_MB) || DEFAULTS.alertMb);
  let previous: number | null = null;
  const timer = setInterval(() => {
    const report = read();
    const used = report.container.usedMb;
    if (used === null) return;
    const delta = previous === null ? 0 : Math.round((used - previous) * 10) / 10;
    previous = used;
    // Growth only. A drop is the kernel giving memory back - after a boot peak settles, for instance - and a line
    // about it is noise in the one instrument this box has.
    if (delta < jumpMb && used < alertMb) return;
    logger.warn(
      `memory-watch used=${used}MB delta=${delta}MB peak=${report.container.peakMb}MB limit=${report.container.limitMb}MB ` +
        `container(anon=${report.container.breakdown.anonMb} file=${report.container.breakdown.fileMb} kernel=${report.container.breakdown.kernelMb}) ` +
        `api(rss=${report.api.rssMb} heap=${report.api.heapUsedMb} heapTotal=${report.api.heapTotalMb} external=${report.api.externalMb} ` +
        `arrayBuffers=${report.api.arrayBuffersMb} v8malloced=${report.api.v8.mallocedMb} v8peakMalloced=${report.api.v8.peakMallocedMb}) ` +
        `process(anon=${report.api.process.anonymousMb} privateDirty=${report.api.process.privateDirtyMb} swap=${report.api.process.swapMb} ` +
        `threads=${report.api.process.threads}) uptime=${report.uptimeSeconds}s`,
    );
  }, everyMs);
  timer.unref?.();
  return () => clearInterval(timer);
}
