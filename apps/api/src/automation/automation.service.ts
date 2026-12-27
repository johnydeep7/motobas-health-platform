import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { MessagingProvider } from '../messaging/messaging.provider';
import { PushProvider } from '../messaging/push.provider';
import { JobHeartbeatService } from '../common/job-heartbeat';
import { MAX_ATTEMPTS, NO_CHANNEL, WHATSAPP_HELD } from '../messaging/outbox-state';
import { WhatsAppService } from '../messaging/whatsapp/whatsapp.service';
import { sqlTable } from '../common/db-schema';

export { NO_CHANNEL };

/** Every date in this file is a Cairo calendar day, because that is the day a clinic and its patients live in. */
export const CAIRO = 'Africa/Cairo';
export const DIGEST_ACTION = 'DAILY_DIGEST';

export interface DigestAlert {
  code: string;
  severity: 'INFO' | 'WARNING' | 'ERROR';
  title: string;
  detail: string;
}

export interface DailyDigest {
  date: string;
  generatedAt: string;
  bookings: { created: number; confirmed: number; cancelled: number; expired: number; pending: number };
  visits: { scheduled: number; completed: number; noShow: number; cancelled: number };
  newPlaces: number;
  newOrganizations: number;
  newPatients: number;
  notifications: { remindersSent: number; failed: number; noChannel: number; held: number; queued: number };
  topClinics: Array<{ name: string; bookings: number }>;
  today: { upcoming: number };
}

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** YYYY-MM-DD of an instant, in Cairo. */
export function cairoDateKey(instant: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: CAIRO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);
}

/** The Cairo day before `now`, as YYYY-MM-DD. Done in UTC arithmetic so a DST change cannot shift the answer. */
export function previousCairoDay(now: Date = new Date()): string {
  const [y, m, d] = cairoDateKey(now).split('-').map(Number);
  const back = new Date(Date.UTC(y, m - 1, d));
  back.setUTCDate(back.getUTCDate() - 1);
  return back.toISOString().slice(0, 10);
}

@Injectable()
export class AutomationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly messaging: MessagingProvider,
    private readonly push: PushProvider,
    private readonly heartbeat: JobHeartbeatService,
    private readonly whatsapp: WhatsAppService,
  ) {}

  /** What the platform can actually deliver today: a channel that is switched on is not the same as one that works. */
  channels() {
    const provider = this.messaging.name;
    const production = process.env.NODE_ENV === 'production';
    const canDeliver = provider === 'telegram' || provider === 'webhook' || (provider === 'console' && !production);
    return {
      messaging: {
        provider,
        canDeliver,
        note: canDeliver
          ? 'رسائل المرضى شغالة على القناة دي.'
          : this.whatsapp.ready
            ? 'رسائل المرضى بتخرج على واتساب.'
            : provider === 'telegram'
              ? 'قناة تليجرام متظبطة بس محتاجة بوت مربوط (توكن البوت من BotFather).'
              : 'مفيش قناة رسائل مفعّلة، فتأكيد الحجز وتذكير الميعاد مش بيوصلوا للمريض.',
      },
      push: {
        provider: this.push.name,
        enabled: this.push.enabled,
        note: this.push.enabled
          ? 'إشعارات الموبايل للعيادات شغالة على أجهزة التطبيق المسجلة.'
          : 'إشعارات الموبايل متوقفة، فالعيادة مش هتعرف بالحجز غير لو فاتحة اللوحة أو التطبيق.',
      },
      whatsapp: this.whatsapp.status(),
    };
  }

  async status() {
    const now = new Date();
    const since = new Date(now.getTime() - 86_400_000);
    const in24 = new Date(now.getTime() + 86_400_000);

    const started = Date.now();
    let databaseOk = true;
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      databaseOk = false;
    }
    const databaseLatencyMs = Date.now() - started;

    const [queued, held, dead, retrying, sent24h, failed24h, noChannel24h, lastErrors, remindersDue24h, devices, digestToday] =
      await Promise.all([
        this.prisma.notificationOutbox.count({
          where: { processedAt: null, attemptCount: { lt: MAX_ATTEMPTS }, NOT: { lastError: WHATSAPP_HELD } },
        }),
        this.prisma.notificationOutbox.count({ where: { processedAt: null, lastError: WHATSAPP_HELD } }),
        this.prisma.notificationOutbox.count({ where: { processedAt: null, attemptCount: { gte: MAX_ATTEMPTS } } }),
        this.prisma.notificationOutbox.count({ where: { processedAt: null, attemptCount: { gt: 0 } } }),
        this.prisma.notificationOutbox.count({ where: { processedAt: { gte: since }, lastError: null } }),
        this.prisma.notificationOutbox.count({
          where: { processedAt: { gte: since }, lastError: { not: null }, NOT: { lastError: NO_CHANNEL } },
        }),
        this.prisma.notificationOutbox.count({ where: { processedAt: { gte: since }, lastError: NO_CHANNEL } }),
        this.prisma.$queryRaw<Array<{ error: string; n: number }>>(Prisma.sql`
        SELECT last_error AS error, count(*)::int AS n
        FROM ${Prisma.raw(sqlTable('notification_outbox'))}
        WHERE processed_at >= ${since} AND last_error IS NOT NULL AND last_error <> ${NO_CHANNEL}
        GROUP BY 1 ORDER BY 2 DESC LIMIT 3`),
        this.prisma.booking.count({ where: { status: 'CONFIRMED', confirmedStartAt: { gt: now, lte: in24 } } }),
        this.prisma.deviceToken.count(),
        this.prisma.auditLog.findFirst({
          where: { action: DIGEST_ACTION },
          orderBy: { createdAt: 'desc' },
          select: { entityId: true, createdAt: true },
        }),
      ]);

    const channels = this.channels();
    const beats = this.heartbeat.snapshot();
    const yesterday = previousCairoDay(now);

    const alerts: DigestAlert[] = [];
    if (!databaseOk)
      alerts.push({
        code: 'DATABASE_DOWN',
        severity: 'ERROR',
        title: 'قاعدة البيانات مش مستجيبة',
        detail: 'الصحة في /api/v1/health هتفشل، وUptimeRobot هيبعت إنذار.',
      });
    if (!channels.messaging.canDeliver && remindersDue24h > 0) {
      alerts.push({
        code: 'NO_MESSAGING_CHANNEL',
        severity: 'WARNING',
        title: `${remindersDue24h} تذكير مستحق مش هيتابعت`,
        detail: 'مفيش قناة رسائل مفعّلة. المرضى هيفضلوا محتاجين مكالمة من العيادة لحد ما تليجرام أو واتساب يتظبط.',
      });
    }
    if (channels.whatsapp.enabled && !channels.whatsapp.ready) {
      alerts.push({
        code: 'WHATSAPP_NOT_CONFIGURED',
        severity: 'ERROR',
        title: 'واتساب مفعّل بس ناقصه إعدادات',
        detail: `ناقص: ${channels.whatsapp.missing.join('، ')}. مفيش رسالة هتخرج لحد ما يتظبطوا، والرسايل بتتخزن مشتبكة.`,
      });
    }
    if (held > 0 && !channels.whatsapp.enabled) {
      alerts.push({
        code: 'WHATSAPP_HELD',
        severity: 'INFO',
        title: `${held} رسالة مستنية واتساب (مشتبكة)`,
        detail: 'واتساب مقفول، فالرسايل دي محفوظة في الطابور ومش بتتبعت. العيادة بتتقالها تكلم المريض.',
      });
    }
    if (failed24h > 0) {
      alerts.push({
        code: 'OUTBOX_FAILED',
        severity: 'ERROR',
        title: `${failed24h} رسالة فشلت في آخر 24 ساعة`,
        detail: lastErrors[0] ? `آخر سبب: ${lastErrors[0].error}` : 'راجع الطابور تحت.',
      });
    }
    if (dead > 0) {
      alerts.push({
        code: 'OUTBOX_DEAD',
        severity: 'WARNING',
        title: `${dead} رسالة وقفت بعد ${MAX_ATTEMPTS} محاولات`,
        detail: 'قديمة، ومالهاش قناة تقدر تبعتلها. بتتحسب هنا بدل ما تفضل في الطابور للأبد.',
      });
    }
    if (channels.push.enabled && devices === 0) {
      alerts.push({
        code: 'NO_PUSH_DEVICES',
        severity: 'INFO',
        title: 'مفيش جهاز مسجل للإشعارات',
        detail: 'أول ما حد من العيادة يفتح التطبيق ويسجل دخول، جهازه هيتسجل وهيوصله إشعار الحجز الجديد.',
      });
    }
    if (!digestToday || digestToday.entityId < yesterday) {
      alerts.push({
        code: 'DIGEST_MISSING',
        severity: 'INFO',
        title: 'تقرير أمس لسه ماتحفظش',
        detail: 'الوظيفة بتشتغل كل 10 دقايق وبتلحق اليوم اللي فات لو الخدمة كانت نايمة.',
      });
    }

    return {
      generatedAt: now.toISOString(),
      database: { ok: databaseOk, latencyMs: databaseLatencyMs },
      channels,
      outbox: { queued, held, dead, retrying, sent24h, failed24h, noChannel24h, lastErrors },
      reminders: {
        due24h: remindersDue24h,
        createdLessThan3hAgo: await this.prisma.booking.count({
          where: {
            status: 'CONFIRMED',
            confirmedStartAt: { gt: now, lte: in24 },
            createdAt: { gt: new Date(now.getTime() - 3 * 3_600_000) },
          },
        }),
      },
      push: { ...channels.push, devices },
      jobs: beats.jobs,
      processStartedAt: beats.startedAt,
      lastDigest: digestToday ? { date: digestToday.entityId, savedAt: digestToday.createdAt.toISOString() } : null,
      alerts,
    };
  }

  /** One Cairo day of the platform's own numbers: what came in, what was seen, what was new, what did not go out. */
  async digest(dateIn?: string): Promise<DailyDigest> {
    // Two kinds of timestamp sit side by side: `created_at` is a naive UTC timestamp (the Prisma default) while
    // `confirmed_start_at` is timestamptz. A naive one has to be read as UTC before it is moved to Cairo, or the
    // day boundary silently shifts by the offset.
    const date = dateIn ?? previousCairoDay();
    if (!DATE_KEY.test(date) || Number.isNaN(Date.parse(`${date}T12:00:00Z`)))
      throw new BadRequestException({ code: 'AUTOMATION_INVALID_DATE_EXPECTED_YYYY_MM_DD', message: 'Invalid date, expected YYYY-MM-DD' });

    const [byCreated, byVisit, places, orgs, patients, notes, top, upcoming] = await Promise.all([
      this.prisma.$queryRaw<Array<{ status: string; n: number }>>(Prisma.sql`
        SELECT status::text AS status, count(*)::int AS n FROM ${Prisma.raw(sqlTable('bookings'))}
        WHERE ((created_at AT TIME ZONE 'UTC') AT TIME ZONE ${CAIRO})::date = ${date}::date GROUP BY 1`),
      this.prisma.$queryRaw<Array<{ status: string; n: number }>>(Prisma.sql`
        SELECT status::text AS status, count(*)::int AS n FROM ${Prisma.raw(sqlTable('bookings'))}
        WHERE (confirmed_start_at AT TIME ZONE ${CAIRO})::date = ${date}::date GROUP BY 1`),
      this.prisma.$queryRaw<Array<{ n: number }>>(Prisma.sql`
        SELECT count(*)::int AS n FROM ${Prisma.raw(sqlTable('directory_listings'))} WHERE ((created_at AT TIME ZONE 'UTC') AT TIME ZONE ${CAIRO})::date = ${date}::date`),
      this.prisma.$queryRaw<Array<{ n: number }>>(Prisma.sql`
        SELECT count(*)::int AS n FROM ${Prisma.raw(sqlTable('organizations'))} WHERE ((created_at AT TIME ZONE 'UTC') AT TIME ZONE ${CAIRO})::date = ${date}::date`),
      this.prisma.$queryRaw<Array<{ n: number }>>(Prisma.sql`
        SELECT count(*)::int AS n FROM ${Prisma.raw(sqlTable('patient_profiles'))} WHERE ((created_at AT TIME ZONE 'UTC') AT TIME ZONE ${CAIRO})::date = ${date}::date`),
      this.prisma.$queryRaw<Array<{ reminders_sent: number; failed: number; no_channel: number; held: number; queued: number }>>(Prisma.sql`
        SELECT
          count(*) FILTER (WHERE processed_at IS NOT NULL AND last_error IS NULL AND event_type = 'BOOKING_REMINDER')::int AS reminders_sent,
          count(*) FILTER (WHERE last_error IS NOT NULL AND last_error <> ${NO_CHANNEL})::int AS failed,
          count(*) FILTER (WHERE last_error = ${NO_CHANNEL})::int AS no_channel,
          count(*) FILTER (WHERE last_error = ${WHATSAPP_HELD})::int AS held,
          count(*) FILTER (WHERE processed_at IS NULL)::int AS queued
        FROM ${Prisma.raw(sqlTable('notification_outbox'))} WHERE ((created_at AT TIME ZONE 'UTC') AT TIME ZONE ${CAIRO})::date = ${date}::date`),
      this.prisma.$queryRaw<Array<{ name: string; bookings: number }>>(Prisma.sql`
        SELECT o.name AS name, count(*)::int AS bookings
        FROM ${Prisma.raw(sqlTable('bookings'))} b
        JOIN ${Prisma.raw(sqlTable('branch_services'))} bs ON bs.id = b.branch_service_id
        JOIN ${Prisma.raw(sqlTable('branches'))} br ON br.id = bs.branch_id
        JOIN ${Prisma.raw(sqlTable('organizations'))} o ON o.id = br.organization_id
        WHERE (b.confirmed_start_at AT TIME ZONE ${CAIRO})::date = ${date}::date
        GROUP BY 1 ORDER BY 2 DESC LIMIT 5`),
      this.prisma.$queryRaw<Array<{ n: number }>>(Prisma.sql`
        SELECT count(*)::int AS n FROM ${Prisma.raw(sqlTable('bookings'))}
        WHERE status IN ('CONFIRMED', 'CHECKED_IN') AND confirmed_start_at > now()
          AND (confirmed_start_at AT TIME ZONE ${CAIRO})::date = (now() AT TIME ZONE ${CAIRO})::date`),
    ]);

    const pick = (rows: Array<{ status: string; n: number }>, status: string) => rows.find((r) => r.status === status)?.n ?? 0;
    const total = (rows: Array<{ status: string; n: number }>) => rows.reduce((n, r) => n + r.n, 0);

    return {
      date,
      generatedAt: new Date().toISOString(),
      bookings: {
        created: total(byCreated),
        confirmed: pick(byCreated, 'CONFIRMED'),
        cancelled: pick(byCreated, 'CANCELLED'),
        expired: pick(byCreated, 'EXPIRED'),
        pending: pick(byCreated, 'PENDING'),
      },
      visits: {
        scheduled: total(byVisit),
        completed: pick(byVisit, 'COMPLETED'),
        noShow: pick(byVisit, 'NO_SHOW'),
        cancelled: pick(byVisit, 'CANCELLED'),
      },
      newPlaces: places[0]?.n ?? 0,
      newOrganizations: orgs[0]?.n ?? 0,
      newPatients: patients[0]?.n ?? 0,
      notifications: {
        remindersSent: notes[0]?.reminders_sent ?? 0,
        failed: notes[0]?.failed ?? 0,
        noChannel: notes[0]?.no_channel ?? 0,
        held: notes[0]?.held ?? 0,
        queued: notes[0]?.queued ?? 0,
      },
      topClinics: top,
      today: { upcoming: upcoming[0]?.n ?? 0 },
    };
  }

  /** Computes a day's digest once and keeps it in the audit trail. Returns false when that day is already saved. */
  async saveDigestIfMissing(date: string): Promise<boolean> {
    const existing = await this.prisma.auditLog.findFirst({ where: { action: DIGEST_ACTION, entityId: date }, select: { id: true } });
    if (existing) return false;
    const digest = await this.digest(date);
    await this.prisma.auditLog.create({
      data: {
        actorType: 'SYSTEM',
        action: DIGEST_ACTION,
        entityType: 'PLATFORM',
        entityId: date,
        metadata: digest as unknown as Prisma.InputJsonValue,
      },
    });
    return true;
  }

  async storedDigests(limit = 7): Promise<Array<{ date: string; savedAt: string; digest: DailyDigest }>> {
    const rows = await this.prisma.auditLog.findMany({
      where: { action: DIGEST_ACTION },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 31),
      select: { entityId: true, createdAt: true, metadata: true },
    });
    return rows.map((r) => ({ date: r.entityId, savedAt: r.createdAt.toISOString(), digest: r.metadata as unknown as DailyDigest }));
  }
}
