import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditActorType, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateScheduleRuleDto } from './dto/create-schedule-rule.dto';
import { CreateScheduleExceptionDto } from './dto/create-schedule-exception.dto';
import { GenerateSlotsDto } from './dto/generate-slots.dto';
import { addDays, localDateTimeToUtc, minutesOfDay, parseLocalDate, weekdayOf } from './scheduling.time';
import { liveHold } from '../common/slot-holds';

@Injectable()
export class SchedulingService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertService(organizationId: string, branchId: string, serviceId: string) {
    const service = await this.prisma.branchService.findFirst({
      where: { id: serviceId, branchId, branch: { organizationId } },
      select: { id: true, doctorId: true, durationMinutes: true, bufferMinutes: true, capacity: true, isActive: true },
    });
    if (!service) throw new NotFoundException({ code: 'ORG_SERVICE_NOT_IN_BRANCH', message: 'Service not found in this branch' });
    if (!service.durationMinutes || service.durationMinutes < 5) {
      throw new BadRequestException({
        code: 'SCHEDULE_DURATION_REQUIRED',
        message: 'Set a valid service duration before configuring a schedule',
      });
    }
    return service;
  }

  async listRules(organizationId: string, branchId: string, serviceId: string) {
    await this.assertService(organizationId, branchId, serviceId);
    return this.prisma.scheduleRule.findMany({
      where: { branchServiceId: serviceId },
      orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }],
    });
  }

  async createRule(userId: string, organizationId: string, branchId: string, serviceId: string, dto: CreateScheduleRuleDto) {
    await this.assertService(organizationId, branchId, serviceId);
    if (minutesOfDay(dto.endTime) <= minutesOfDay(dto.startTime)) {
      throw new BadRequestException({
        code: 'SCHEDULE_END_BEFORE_START',
        message: 'Schedule endTime must be later than startTime; overnight shifts must be split across days',
      });
    }
    const from = parseLocalDate(dto.effectiveFrom);
    const to = dto.effectiveTo ? parseLocalDate(dto.effectiveTo) : null;
    if (to && to < from)
      throw new BadRequestException({ code: 'SCHEDULE_EFFECTIVE_RANGE', message: 'effectiveTo cannot be before effectiveFrom' });

    const rules = await this.prisma.scheduleRule.findMany({
      where: { branchServiceId: serviceId, weekday: dto.weekday, isActive: true },
    });
    const overlaps = rules.some((rule) => {
      const existingFrom = rule.effectiveFrom;
      const existingTo = rule.effectiveTo ?? new Date('9999-12-31T00:00:00.000Z');
      const newTo = to ?? new Date('9999-12-31T00:00:00.000Z');
      const datesOverlap = from <= existingTo && existingFrom <= newTo;
      const timesOverlap =
        minutesOfDay(dto.startTime) < minutesOfDay(rule.endTime) && minutesOfDay(rule.startTime) < minutesOfDay(dto.endTime);
      return datesOverlap && timesOverlap;
    });
    if (overlaps) throw new ConflictException({ code: 'SCHEDULE_RULE_OVERLAPS', message: 'This rule overlaps an active schedule rule' });
    try {
      const rule = await this.prisma.scheduleRule.create({
        data: {
          branchServiceId: serviceId,
          weekday: dto.weekday,
          startTime: dto.startTime,
          endTime: dto.endTime,
          effectiveFrom: from,
          effectiveTo: to,
          isActive: dto.isActive ?? true,
        },
      });
      await this.prisma.auditLog.create({
        data: {
          actorUserId: userId,
          actorType: AuditActorType.USER,
          action: 'SCHEDULE_RULE_CREATED',
          entityType: 'ScheduleRule',
          entityId: rule.id,
        },
      });
      return rule;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (
        (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') ||
        message.includes('schedule_rules_no_overlap') ||
        message.includes('23P01')
      ) {
        throw new ConflictException({
          code: 'SCHEDULE_RULE_DUPLICATE',
          message: 'This schedule rule duplicates or overlaps an active rule',
        });
      }
      throw error;
    }
  }

  async deactivateRule(userId: string, organizationId: string, branchId: string, serviceId: string, ruleId: string) {
    await this.assertService(organizationId, branchId, serviceId);
    const rule = await this.prisma.scheduleRule.findFirst({ where: { id: ruleId, branchServiceId: serviceId } });
    if (!rule) throw new NotFoundException({ code: 'SCHEDULE_RULE_NOT_FOUND', message: 'Schedule rule not found' });
    const updated = await this.prisma.scheduleRule.update({ where: { id: ruleId }, data: { isActive: false } });
    const rangeEnd = updated.effectiveTo ? addDays(updated.effectiveTo, 1) : addDays(new Date(), 61);
    const candidates = await this.prisma.availabilitySlot.findMany({
      where: {
        branchServiceId: serviceId,
        startsAt: {
          gte: localDateTimeToUtc(updated.effectiveFrom.toISOString().slice(0, 10), '00:00'),
          lt: updated.effectiveTo ? localDateTimeToUtc(addDays(updated.effectiveTo, 1).toISOString().slice(0, 10), '00:00') : rangeEnd,
        },
      },
      select: { id: true, startsAt: true },
    });
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Cairo',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    const weekdayIndex: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const matchingIds = candidates
      .filter((slot) => {
        const parts = Object.fromEntries(formatter.formatToParts(slot.startsAt).map((part) => [part.type, part.value]));
        const time = `${parts.hour}:${parts.minute}`;
        return weekdayIndex[parts.weekday] === updated.weekday && time >= updated.startTime && time < updated.endTime;
      })
      .map((slot) => slot.id);
    if (matchingIds.length) {
      await this.prisma.availabilitySlot.updateMany({
        where: { id: { in: matchingIds }, bookedCount: 0 },
        data: { status: 'CLOSED', doctorId: null },
      });
      await this.prisma.availabilitySlot.updateMany({
        where: { id: { in: matchingIds }, bookedCount: { gt: 0 } },
        data: { status: 'CLOSED' },
      });
    }
    await this.prisma.auditLog.create({
      data: {
        actorUserId: userId,
        actorType: AuditActorType.USER,
        action: 'SCHEDULE_RULE_DEACTIVATED',
        entityType: 'ScheduleRule',
        entityId: ruleId,
        metadata: { futureSlotsClosed: matchingIds.length },
      },
    });
    return { rule: updated, futureSlotsClosed: matchingIds.length };
  }

  async createException(userId: string, organizationId: string, branchId: string, serviceId: string, dto: CreateScheduleExceptionDto) {
    await this.assertService(organizationId, branchId, serviceId);
    const date = parseLocalDate(dto.date);
    if (!dto.isClosed) {
      if (!dto.startTime || !dto.endTime || minutesOfDay(dto.endTime) <= minutesOfDay(dto.startTime)) {
        throw new BadRequestException({
          code: 'SCHEDULE_EXCEPTION_TIMES',
          message: 'An open exception requires a valid startTime and later endTime',
        });
      }
    } else if (dto.startTime || dto.endTime) {
      throw new BadRequestException({
        code: 'SCHEDULE_CLOSED_EXCEPTION_HOURS',
        message: 'A closed exception cannot include working hours',
      });
    }
    const startUtc = localDateTimeToUtc(dto.date, '00:00');
    const endUtc = localDateTimeToUtc(addDays(date, 1).toISOString().slice(0, 10), '00:00');
    const exception = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.scheduleException.upsert({
        where: { branchServiceId_date: { branchServiceId: serviceId, date } },
        create: {
          branchServiceId: serviceId,
          date,
          isClosed: dto.isClosed,
          startTime: dto.startTime,
          endTime: dto.endTime,
          reason: dto.reason?.trim(),
        },
        update: { isClosed: dto.isClosed, startTime: dto.startTime, endTime: dto.endTime, reason: dto.reason?.trim() },
      });
      // Previously generated, unbooked slots must not survive a changed exception.
      await tx.availabilitySlot.updateMany({
        where: { branchServiceId: serviceId, startsAt: { gte: startUtc, lt: endUtc }, bookedCount: 0 },
        data: { status: 'CLOSED', doctorId: null },
      });
      await tx.availabilitySlot.updateMany({
        where: { branchServiceId: serviceId, startsAt: { gte: startUtc, lt: endUtc }, bookedCount: { gt: 0 } },
        data: { status: 'CLOSED' },
      });
      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          actorType: AuditActorType.USER,
          action: 'SCHEDULE_EXCEPTION_SET',
          entityType: 'ScheduleException',
          entityId: saved.id,
        },
      });
      return saved;
    });
    const regenerated = dto.isClosed
      ? { attempted: 0, inserted: 0, skippedExisting: 0 }
      : await this.generateSlots(userId, organizationId, branchId, serviceId, { fromDate: dto.date, toDate: dto.date });
    return { exception, regenerated };
  }

  async generateSlots(userId: string, organizationId: string, branchId: string, serviceId: string, dto: GenerateSlotsDto) {
    const service = await this.assertService(organizationId, branchId, serviceId);
    const from = parseLocalDate(dto.fromDate);
    const to = parseLocalDate(dto.toDate);
    const dayCount = Math.floor((to.getTime() - from.getTime()) / 86400000) + 1;
    if (dayCount < 1 || dayCount > 60)
      throw new BadRequestException({ code: 'SCHEDULE_GENERATION_RANGE', message: 'Generation range must be between 1 and 60 days' });
    const [rules, exceptions] = await Promise.all([
      this.prisma.scheduleRule.findMany({ where: { branchServiceId: serviceId, isActive: true } }),
      this.prisma.scheduleException.findMany({ where: { branchServiceId: serviceId, date: { gte: from, lte: to } } }),
    ]);
    const exceptionByDate = new Map(exceptions.map((e) => [e.date.toISOString().slice(0, 10), e]));
    const now = Date.now();
    const rows: Array<{
      branchServiceId: string;
      doctorId: string | null;
      slotKey: string;
      startsAt: Date;
      endsAt: Date;
      capacity: number;
    }> = [];
    for (let day = 0; day < dayCount; day++) {
      const dateObj = addDays(from, day);
      const dateText = dateObj.toISOString().slice(0, 10);
      const weekday = weekdayOf(dateObj);
      const exception = exceptionByDate.get(dateText);
      if (exception?.isClosed) continue;
      const windows = exception
        ? [{ startTime: exception.startTime!, endTime: exception.endTime! }]
        : rules
            .filter(
              (rule) => rule.weekday === weekday && rule.effectiveFrom <= dateObj && (!rule.effectiveTo || rule.effectiveTo >= dateObj),
            )
            .map((rule) => ({ startTime: rule.startTime, endTime: rule.endTime }));
      for (const window of windows) {
        const startMinute = minutesOfDay(window.startTime);
        const endMinute = minutesOfDay(window.endTime);
        const step = service.durationMinutes! + service.bufferMinutes;
        for (let minute = startMinute; minute + service.durationMinutes! <= endMinute; minute += step) {
          const hhmm = `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
          const endMinuteSlot = minute + service.durationMinutes!;
          const endHhmm = `${String(Math.floor(endMinuteSlot / 60)).padStart(2, '0')}:${String(endMinuteSlot % 60).padStart(2, '0')}`;
          const startsAt = localDateTimeToUtc(dateText, hhmm);
          const endsAt = localDateTimeToUtc(dateText, endHhmm);
          if (startsAt.getTime() <= now) continue;
          rows.push({
            branchServiceId: serviceId,
            doctorId: service.doctorId,
            slotKey: `${serviceId}:${startsAt.toISOString()}`,
            startsAt,
            endsAt,
            capacity: service.capacity,
          });
        }
      }
    }
    if (rows.length > 5000)
      throw new BadRequestException({ code: 'SCHEDULE_SLOT_LIMIT', message: 'Generated slot count exceeds the 5,000 slot safety limit' });
    let result: { count: number };
    let reopened = 0;
    try {
      const inserted = await this.prisma.$transaction(async (tx) => {
        if (!rows.length) return { count: 0 };
        const reopenedResult = await tx.availabilitySlot.updateMany({
          where: { slotKey: { in: rows.map((row) => row.slotKey) }, status: 'CLOSED', bookedCount: 0 },
          data: { status: 'OPEN', doctorId: service.doctorId, capacity: service.capacity },
        });
        reopened = reopenedResult.count;
        return tx.availabilitySlot.createMany({ data: rows, skipDuplicates: true });
      });
      result = inserted;
    } catch (error) {
      // PostgreSQL exclusion violation: same doctor already has an overlapping slot
      // in another service. Prisma wraps this as a constraint error.
      const message = error instanceof Error ? error.message : String(error);
      if (
        message.includes('availability_slots_no_doctor_overlap') ||
        message.includes('schedule_rules_no_overlap') ||
        message.includes('23P01')
      ) {
        throw new ConflictException({
          code: 'SCHEDULE_DOCTOR_OVERLAP',
          message: 'This doctor already has an overlapping schedule in another service',
        });
      }
      throw error;
    }
    await this.prisma.auditLog.create({
      data: {
        actorUserId: userId,
        actorType: AuditActorType.USER,
        action: 'AVAILABILITY_SLOTS_GENERATED',
        entityType: 'BranchService',
        entityId: serviceId,
        metadata: { fromDate: dto.fromDate, toDate: dto.toDate, attempted: rows.length, inserted: result.count },
      },
    });
    return { attempted: rows.length, inserted: result.count, reopened, skippedExisting: rows.length - result.count - reopened };
  }

  async listSlots(organizationId: string, branchId: string, serviceId: string, fromText: string, toText: string) {
    await this.assertService(organizationId, branchId, serviceId);
    const from = parseLocalDate(fromText);
    const to = parseLocalDate(toText);
    const dayCount = Math.floor((to.getTime() - from.getTime()) / 86400000) + 1;
    if (dayCount < 1 || dayCount > 31)
      throw new BadRequestException({ code: 'SCHEDULE_QUERY_RANGE', message: 'Slot query range must be between 1 and 31 days' });
    const startUtc = localDateTimeToUtc(fromText, '00:00');
    const endUtc = localDateTimeToUtc(addDays(to, 1).toISOString().slice(0, 10), '00:00');
    const now = new Date();
    const rows = await this.prisma.availabilitySlot.findMany({
      where: { branchServiceId: serviceId, startsAt: { gte: startUtc, lt: endUtc } },
      orderBy: { startsAt: 'asc' },
      select: {
        id: true,
        startsAt: true,
        endsAt: true,
        capacity: true,
        bookedCount: true,
        status: true,
        // A time kept for the person at the front of that day's waiting list. The desk still sees it, because the desk is
        // the one who confirms that person into it; heldUntil and holdBookingId say whose it is and until when.
        holds: { where: liveHold(now), take: 1, select: { bookingId: true, expiresAt: true } },
      },
    });
    return rows.map(({ holds, ...slot }) => ({
      ...slot,
      heldUntil: holds[0]?.expiresAt ?? null,
      holdBookingId: holds[0]?.bookingId ?? null,
    }));
  }
}
