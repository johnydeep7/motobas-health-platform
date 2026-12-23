import { readFileSync } from 'node:fs';
import v8 from 'node:v8';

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

const V2 = {
  current: '/sys/fs/cgroup/memory.current',
  peak: '/sys/fs/cgroup/memory.peak',
  limit: '/sys/fs/cgroup/memory.max',
  stat: '/sys/fs/cgroup/memory.stat',
};
const V1 = {
  current: '/sys/fs/cgroup/memory/memory.usage_in_bytes',
  peak: '/sys/fs/cgroup/memory/memory.max_usage_in_bytes',
  limit: '/sys/fs/cgroup/memory/memory.limit_in_bytes',
};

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

/**
 * How the container's total splits up. This is the half that answers the question a single number cannot:
 * memory the process asked for (anon) versus file pages it touched (file), which the kernel will drop under
 * pressure without anyone noticing, and kernel accounting (slab, sockets, page tables).
 */
export interface ContainerBreakdown {
  /** Anonymous memory: the heap, the buffers, the stacks. This is the part that cannot be reclaimed. */
  anonMb: number | null;
  /** Page cache and mapped files. Reclaimable: the kernel gives it back rather than killing the process. */
  fileMb: number | null;
  /** Kernel memory charged to the cgroup: slabs, sockets, page tables. */
  kernelMb: number | null;
}

/** The kernel reports memory.stat in bytes, one "key value" pair per line. */
export function readContainerBreakdown(read: FileReader = readText): ContainerBreakdown {
  const stat = attempt(read, V2.stat);
  if (!stat) return { anonMb: null, fileMb: null, kernelMb: null };
  const fields = new Map<string, string>();
  for (const line of stat.split('\n')) {
    const [key, value] = line.trim().split(/\s+/);
    if (key && value) fields.set(key, value);
  }
  return {
    anonMb: toMb(fields.get('anon')),
    fileMb: toMb(fields.get('file')),
    kernelMb: toMb(fields.get('kernel')),
  };
}

/**
 * The process's own resident set, split the way smaps_rollup splits it. Anonymous is the number worth watching on a
 * box with no swap: it is what an out-of-memory kill is actually made of.
 */
export interface ProcessBreakdown {
  rssMb: number | null;
  pssMb: number | null;
  anonymousMb: number | null;
  privateDirtyMb: number | null;
  swapMb: number | null;
  /** Threads, which is how a worker pool or a leaked thread shows itself: each one carries its own stack. */
  threads: number | null;
}

/** smaps_rollup is "Name:   value kB" per line; every value here is in kilobytes. */
export function readProcessBreakdown(read: FileReader = readText): ProcessBreakdown {
  const rollup = attempt(read, '/proc/self/smaps_rollup');
  const status = attempt(read, '/proc/self/status');
  const kb = (name: string): number | null => {
    if (!rollup) return null;
    const match = rollup.match(new RegExp(`^${name}:\\s+(\\d+) kB$`, 'm'));
    if (!match) return null;
    return Math.round(((Number(match[1]) * 1024) / MB) * 10) / 10;
  };
  const threadsMatch = status?.match(/^Threads:\s+(\d+)$/m);
  return {
    rssMb: kb('Rss'),
    pssMb: kb('Pss'),
    anonymousMb: kb('Anonymous'),
    privateDirtyMb: kb('Private_Dirty'),
    swapMb: kb('SwapPss'),
    threads: threadsMatch ? Number(threadsMatch[1]) : null,
  };
}

const round = (bytes: number) => Math.round((bytes / MB) * 10) / 10;

export interface SystemMemory {
  container: ContainerMemory & { headroomMb: number | null; breakdown: ContainerBreakdown };
  api: {
    rssMb: number;
    heapUsedMb: number;
    heapTotalMb: number;
    externalMb: number;
    /** Buffers and typed arrays the JS heap does not own. A leak here is invisible in heapUsed. */
    arrayBuffersMb: number;
    /** What V8 says it holds outside the object heap: compiled code, its own malloc, external memory. */
    v8: { totalHeapMb: number; codeMb: number; mallocedMb: number; peakMallocedMb: number; externalMb: number };
    process: ProcessBreakdown;
  };
  uptimeSeconds: number;
  node: string;
  at: string;
}

export function systemMemory(read: FileReader = readText): SystemMemory {
  const container = readContainerMemory(read);
  const usage = process.memoryUsage();
  const heap = v8.getHeapStatistics();
  const headroomMb =
    container.limitMb !== null && container.usedMb !== null ? Math.round((container.limitMb - container.usedMb) * 10) / 10 : null;
  return {
    container: { ...container, headroomMb, breakdown: readContainerBreakdown(read) },
    api: {
      rssMb: round(usage.rss),
      heapUsedMb: round(usage.heapUsed),
      heapTotalMb: round(usage.heapTotal),
      externalMb: round(usage.external),
      arrayBuffersMb: round(usage.arrayBuffers ?? 0),
      v8: {
        totalHeapMb: round(heap.total_heap_size),
        codeMb: round(heap.total_heap_size_executable),
        mallocedMb: round(heap.malloced_memory),
        peakMallocedMb: round(heap.peak_malloced_memory),
        externalMb: round(heap.external_memory),
      },
      process: readProcessBreakdown(read),
    },
    uptimeSeconds: Math.round(process.uptime()),
    node: process.version,
    at: new Date().toISOString(),
  };
}
