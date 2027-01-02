import { BadRequestException, Injectable } from '@nestjs/common';
import { AuditActorType, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  NEW_FACILITY_BOOKING_ACCEPTANCE_AR,
  NEW_FACILITY_BOOKING_ACCEPTANCE_DEFAULT,
  NEW_FACILITY_BOOKING_ACCEPTANCE_VALUES,
  PLATFORM_RULES_ID,
  RULES,
  RULE_KEYS,
  RULE_DEFAULTS,
  effectiveNewFacilityBookingAcceptance,
  effectiveRules,
  minuteToClock,
  windowProblem,
  type NewFacilityBookingAcceptance,
  type RuleKey,
  type RuleValues,
} from './platform-rules.defaults';
import type { UpdatePlatformRulesDto } from './platform-rules.dto';

/** How long a reader may keep the values: short, so a change he saves is live on the next request. */
export const PLATFORM_RULES_CACHE_MS = 15_000;

type Cached = { at: number; values: RuleValues; newFacilityBookingAcceptance: NewFacilityBookingAcceptance };

/**
 * «قواعد المنصة»: one row the owner writes, read by the parts of the platform those numbers govern.
 *
 * Every reader gets a complete object: a column he never saved reads as the value the code shipped with, so a fresh
 * database, a rollback and the live site behave identically. The values are held for a few seconds in this process only,
 * because a booking asks for them once per patient and the row is one small read.
 *
 * A save writes one change-log row per number that actually moved, with the value before, the value after, and his
 * reason, and refuses a set of values that contradict each other (a window that ends before it starts).
 */
@Injectable()
export class PlatformRulesService {
  private cached: Cached | null = null;

  constructor(private readonly prisma: PrismaService) {}

  /** The row as it stands, read once and held for a few seconds: the numbers and the policy a new facility opens with. */
  private async read(): Promise<Cached> {
    const now = Date.now();
    if (this.cached && now - this.cached.at < PLATFORM_RULES_CACHE_MS) return this.cached;
    const row = await this.prisma.platformRule.findUnique({ where: { id: PLATFORM_RULES_ID } });
    const values = effectiveRules(row as Partial<Record<RuleKey, number | null>> | null);
    const newFacilityBookingAcceptance = effectiveNewFacilityBookingAcceptance(
      (row as { newFacilityBookingAcceptance?: string | null } | null)?.newFacilityBookingAcceptance,
    );
    this.cached = { at: now, values, newFacilityBookingAcceptance };
    return this.cached;
  }

  /** What every part of the platform reads. */
  async get(): Promise<RuleValues> {
    return (await this.read()).values;
  }

  /**
   * The booking policy a facility opens with. Every door that creates one asks here, so the panel is the single place
   * the choice is made, and a column nobody saved still means the product's own promise: a confirmed appointment.
   */
  async newFacilityBookingAcceptance(): Promise<NewFacilityBookingAcceptance> {
    return (await this.read()).newFacilityBookingAcceptance;
  }

  /**
   * The one number a page needs before it draws: how long a password has to be, so a form hint can state the rule that is
   * in force instead of the one that was in the code when the page was written. Nothing that decides a limit, a window or
   * a lockout is published.
   */
  async readPublic() {
    const values = await this.get();
    return { passwordMinLength: values.passwordMinLength };
  }

  /** The panel's copy: every rule with its label, unit, the shipped default, the limits, and the value in force. */
  async readForAdmin() {
    const [row, current] = await Promise.all([this.prisma.platformRule.findUnique({ where: { id: PLATFORM_RULES_ID } }), this.read()]);
    const values = current.values;
    const savedPolicy = (row as { newFacilityBookingAcceptance?: string | null } | null)?.newFacilityBookingAcceptance ?? null;
    return {
      values,
      newFacilityBookingAcceptance: {
        value: current.newFacilityBookingAcceptance,
        saved: savedPolicy,
        isDefault: savedPolicy !== 'AUTO' && savedPolicy !== 'CONFIRM',
        default: NEW_FACILITY_BOOKING_ACCEPTANCE_DEFAULT,
        options: NEW_FACILITY_BOOKING_ACCEPTANCE_VALUES.map((value) => ({ value, label: NEW_FACILITY_BOOKING_ACCEPTANCE_AR[value] })),
      },
      rules: RULE_KEYS.map((key) => {
        const spec = RULES[key];
        const saved = (row as Partial<Record<RuleKey, number | null>> | null)?.[key];
        return {
          key,
          label: spec.label,
          hint: spec.hint ?? null,
          unit: spec.unit,
          clock: spec.clock === true,
          min: spec.min,
          max: spec.max,
          default: spec.def,
          defaultClock: spec.clock ? minuteToClock(spec.def) : null,
          value: values[key],
          valueClock: spec.clock ? minuteToClock(values[key]) : null,
          isDefault: typeof saved !== 'number',
        };
      }),
      windowProblem: windowProblem(values),
    };
  }

  /**
   * One save. Only what the panel sent is touched, every number that moved is its own change-log row, and a save whose
   * result would contradict itself is refused before anything is written.
   */
  async update(adminId: string, dto: UpdatePlatformRulesDto) {
    const current = await this.read();
    const before = current.values;
    const reason = typeof dto.reason === 'string' && dto.reason.trim() ? dto.reason.trim() : null;

    const next: RuleValues = { ...before };
    const moved: RuleKey[] = [];
    // A null clears the number back to the value the code shipped with; a number is the new value. Either way what the
    // log records is the value in force before and the value in force after, never a null a reader has to interpret.
    const written: Partial<Record<RuleKey, number | null>> = {};
    for (const key of RULE_KEYS) {
      const raw = (dto as Record<string, unknown>)[key];
      if (raw !== null && typeof raw !== 'number') continue;
      const effective = raw === null ? RULE_DEFAULTS[key] : raw;
      if (effective !== before[key]) moved.push(key);
      next[key] = effective;
      written[key] = raw as number | null;
    }
    // «المنشأة الجديدة تبدأ إزاي»: one choice, not a number, so it is written and logged beside the numbers rather than
    // through their range check. A null puts it back on the shipped answer, which is direct booking.
    const policyRaw = (dto as { newFacilityBookingAcceptance?: NewFacilityBookingAcceptance | null }).newFacilityBookingAcceptance;
    const policyGiven = policyRaw === 'AUTO' || policyRaw === 'CONFIRM' || policyRaw === null;
    const policyNext = policyRaw ?? NEW_FACILITY_BOOKING_ACCEPTANCE_DEFAULT;
    const policyMoved = policyGiven && policyNext !== current.newFacilityBookingAcceptance;

    const problem = windowProblem(next);
    if (problem) throw new BadRequestException(problem);
    if (!moved.length && !policyMoved) return { ...(await this.readForAdmin()), changed: 0 };

    const data = {
      ...Object.fromEntries(moved.map((key) => [key, written[key]])),
      ...(policyMoved ? { newFacilityBookingAcceptance: policyRaw } : {}),
    } as Prisma.PlatformRuleUpdateInput;
    await this.prisma.$transaction(async (tx) => {
      await tx.platformRule.upsert({
        where: { id: PLATFORM_RULES_ID },
        create: { id: PLATFORM_RULES_ID, ...(data as Prisma.PlatformRuleCreateInput), updatedBy: adminId },
        update: { ...data, updatedBy: adminId },
      });
      for (const key of moved) {
        await tx.auditLog.create({
          data: {
            actorType: AuditActorType.ADMIN,
            action: 'PLATFORM_RULE_CHANGED',
            entityType: 'PlatformRule',
            entityId: PLATFORM_RULES_ID,
            reason,
            metadata: {
              platformAdminId: adminId,
              field: key,
              from: before[key] as Prisma.InputJsonValue,
              to: next[key] as Prisma.InputJsonValue,
            },
          },
        });
      }
      if (policyMoved) {
        await tx.auditLog.create({
          data: {
            actorType: AuditActorType.ADMIN,
            action: 'PLATFORM_RULE_CHANGED',
            entityType: 'PlatformRule',
            entityId: PLATFORM_RULES_ID,
            reason,
            metadata: {
              platformAdminId: adminId,
              field: 'newFacilityBookingAcceptance',
              from: current.newFacilityBookingAcceptance,
              to: policyNext,
            },
          },
        });
      }
    });
    this.cached = null;
    return { ...(await this.readForAdmin()), changed: moved.length + (policyMoved ? 1 : 0) };
  }

  /** The shipped values, for a reader that must not wait on the database (tests and pure helpers). */
  defaults(): RuleValues {
    return { ...RULE_DEFAULTS };
  }
}
