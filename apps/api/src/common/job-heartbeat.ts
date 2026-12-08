import { Global, Injectable, Module } from '@nestjs/common';

export interface JobRun {
  name: string;
  at: string;
  ok: boolean;
  note?: string;
}

/**
 * The last run of each background job, kept in memory.
 *
 * The API process is the only writer, so a restart simply means "since this process started" — which is exactly
 * the question the operations panel asks: are the automations still ticking, or did something silently stop?
 * Durable facts (bookings, queued notifications, the saved daily digest) are read from the database separately.
 */
@Injectable()
export class JobHeartbeatService {
  private readonly runs = new Map<string, JobRun>();
  readonly startedAt = new Date();

  beat(name: string, ok = true, note?: string): void {
    this.runs.set(name, { name, at: new Date().toISOString(), ok, note: note ? note.slice(0, 200) : undefined });
  }

  snapshot(): { startedAt: string; jobs: JobRun[] } {
    return {
      startedAt: this.startedAt.toISOString(),
      jobs: [...this.runs.values()].sort((a, b) => a.name.localeCompare(b.name)),
    };
  }
}

@Global()
@Module({ providers: [JobHeartbeatService], exports: [JobHeartbeatService] })
export class JobHeartbeatModule {}
