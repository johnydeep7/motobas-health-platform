import { readFileSync } from 'node:fs';

/**
 * What the instance is really using, for the one question the free 512 MB container keeps asking:
 * does the API and the site still fit in one box, or is it time to go back to two services?
 *
 * Render keeps its own memory graph behind paid compute, so nothing on the free plan answers that. The cgroup the
 * container runs in does: memory.current is the total for both Node processes, memory.peak is the worst moment since
 * the instance started, and memory.max is the ceiling the platform set. The API process's own numbers come from
 * process.memoryUsage(), which is the other half of the picture: how much of the total is the API rather than the site.
 *
 * Read-only, a handful of file reads, no allocation worth mentioning, and nothing here is exposed publicly: the route
 * that serves it sits behind the platform administrator's session.
 */

const MB = 1024 * 1024;
/** cgroup v1 reports an unlimited ceiling as a number near 2^63; anything that large is "no limit", not a reading. */
const NO_LIMIT = 1e12;

export type FileReader = (path: string) => string;

export interface ContainerMemory {
  /** Total memory used by everything in the container, both processes and their shared libraries. */
  usedMb: number | null;
  /** The highest total since this instance started: the number that says how close a peak came to the ceiling. */
  peakMb: number | null;
  /** The ceiling the platform set on the container. */
  limitMb: number | null;
  source: 'cgroup-v2' | 'cgroup-v1' | 'unavailable';
}

const V2 = { current: '/sys/fs/cgroup/memory.current', peak: '/sys/fs/cgroup/memory.peak', limit: '/sys/fs/cgroup/memory.max' };
const V1 = { current: '/sys/fs/cgroup/memory/memory.usage_in_bytes', peak: '/sys/fs/cgroup/memory/memory.max_usage_in_bytes', limit: '/sys/fs/cgroup/memory/memory.limit_in_bytes' };

const readText: FileReader = (path) => readFileSync(path, 'utf8').trim();

function attempt(read: FileReader, path: string): string | undefined {
  try {
    return read(path);
  } catch {
    return undefined;
  }
}

/** Bytes to megabytes, one decimal place: enough to see a trend, no more precision than the reading has. */
function toMb(raw: string | undefined): number | null {
  if (!raw || raw === 'max') return null;
  const bytes = Number(raw);
  if (!Number.isFinite(bytes) || bytes <= 0 || bytes >= NO_LIMIT) return null;
  return Math.round((bytes / MB) * 10) / 10;
}

export function readContainerMemory(read: FileReader = readText): ContainerMemory {
  const v2Current = attempt(read, V2.current);
  const paths = v2Current === undefined ? V1 : V2;
  const current = v2Current ?? attempt(read, V1.current);
  if (current === undefined) return { usedMb: null, peakMb: null, limitMb: null, source: 'unavailable' };
  return {
    usedMb: toMb(current),
    peakMb: toMb(attempt(read, paths.peak)),
    limitMb: toMb(attempt(read, paths.limit)),
    source: v2Current === undefined ? 'cgroup-v1' : 'cgroup-v2',
  };
}

const round = (bytes: number) => Math.round((bytes / MB) * 10) / 10;

export interface SystemMemory {
  container: ContainerMemory & { headroomMb: number | null };
  api: { rssMb: number; heapUsedMb: number; heapTotalMb: number; externalMb: number };
  uptimeSeconds: number;
  node: string;
  at: string;
}

export function systemMemory(read: FileReader = readText): SystemMemory {
  const container = readContainerMemory(read);
  const usage = process.memoryUsage();
  const headroomMb = container.limitMb !== null && container.usedMb !== null
    ? Math.round((container.limitMb - container.usedMb) * 10) / 10
    : null;
  return {
    container: { ...container, headroomMb },
    api: {
      rssMb: round(usage.rss),
      heapUsedMb: round(usage.heapUsed),
      heapTotalMb: round(usage.heapTotal),
      externalMb: round(usage.external),
    },
    uptimeSeconds: Math.round(process.uptime()),
    node: process.version,
    at: new Date().toISOString(),
  };
}
