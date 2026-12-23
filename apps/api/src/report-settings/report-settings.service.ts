import { BadRequestException, Injectable } from '@nestjs/common';
import { AuditActorType, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { REPORT_LABELS, REPORT_KEYS, REPORT_SETTINGS_ID, isReportKey, type ReportKey } from './report-settings.defaults';
import type { UpdateReportSwitchesDto } from './report-settings.dto';

/** How long a clinic's browser may keep the list: short, so a change he saves shows up on the next visit. */
export const REPORT_SWITCHES_CACHE_SECONDS = 60;

function readHidden(value: Prisma.JsonValue | null | undefined): ReportKey[] {
  if (!Array.isArray(value)) return [];
  const keys: ReportKey[] = [];
  for (const row of value) if (isReportKey(row) && !keys.includes(row)) keys.push(row);
  return keys;
}

/**
 * Which reports a clinic's screen shows. The owner switches blocks off in «تحكم الموقع»; the clinic's screen reads the
 * list and draws the rest. Nothing is deleted, and an empty list means everything shows.
 */
@Injectable()
export class ReportSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async read(): Promise<{ hidden: ReportKey[] }> {
    const row = await this.prisma.reportSettings.findUnique({ where: { id: REPORT_SETTINGS_ID } });
    return { hidden: readHidden(row?.hidden) };
  }

  async readForAdmin() {
    const settings = await this.read();
    return { ...settings, keys: REPORT_KEYS.map((key) => ({ key, label: REPORT_LABELS[key] })) };
  }

  /**
   * What one clinic's screen shows: the owner's list is the ceiling, and the clinic's own list is what it hid on top.
   * A key the owner switched off stays off whatever the clinic saved, and `locked` says which of them those are so the
   * clinic's panel can show them closed instead of offering a switch that would do nothing.
   */
  async readForOrganization(organizationId: string) {
    const [owner, organization] = await Promise.all([
      this.read(),
      this.prisma.organization.findUnique({ where: { id: organizationId }, select: { reportHidden: true, reportLocked: true } }),
    ]);
    if (!organization) throw new BadRequestException('المؤسسة مش موجودة.');
    const mine = readHidden(organization.reportHidden);
    const aimed = readHidden(organization.reportLocked);
    const locked = [...new Set([...owner.hidden, ...aimed])];
    const effective = [...new Set([...locked, ...mine])];
    return { hidden: effective, locked, own: mine, aimed };
  }

  /**
   * One clinic saving its own list. A key the owner switched off is refused by name rather than stored and ignored: the
   * clinic is told the report is closed from above instead of believing it hid something it never controlled.
   */
  async updateForOrganization(organizationId: string, hidden: ReportKey[]) {
    const owner = await this.read();
    const aimed = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { reportLocked: true } });
    if (!aimed) throw new BadRequestException('المؤسسة مش موجودة.');
    const closed = [...new Set([...owner.hidden, ...readHidden(aimed.reportLocked)])];
    const refused = [...new Set(hidden)].filter((key) => closed.includes(key));
    if (refused.length) throw new BadRequestException('فيه تقرير مقفول من إدارة ميعاد، مش من حق العيادة تفتحه.');
    const own = [...new Set(hidden)];
    await this.prisma.$transaction(async (tx) => {
      await tx.organization.update({ where: { id: organizationId }, data: { reportHidden: own as unknown as Prisma.InputJsonValue } });
      await tx.auditLog.create({
        data: {
          actorType: AuditActorType.USER,
          action: 'ORG_REPORT_SWITCHES_UPDATED',
          entityType: 'Organization',
          entityId: organizationId,
          reason: 'العيادة خفت تقارير من شاشتها',
          metadata: { hidden: own as unknown as Prisma.InputJsonValue },
        },
      });
    });
    return this.readForOrganization(organizationId);
  }

  /** What the panel shows when «يطبّق على» is one clinic: the keys closed for it alone. */
  async readLockedForOrganization(organizationId: string) {
    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { name: true, reportLocked: true },
    });
    if (!organization) throw new BadRequestException('المؤسسة مش موجودة.');
    return { organizationId, name: organization.name, hidden: readHidden(organization.reportLocked) };
  }

  /**
   * The owner closing reports for one clinic. It is the same list as the global one, aimed at one place: the clinic
   * keeps its own hidden list, and a key closed here cannot be opened by the clinic afterwards.
   */
  async updateLockedForOrganization(adminId: string, organizationId: string, hidden: ReportKey[]) {
    const before = await this.readLockedForOrganization(organizationId);
    const own = [...new Set(hidden)];
    await this.prisma.$transaction(async (tx) => {
      await tx.organization.update({ where: { id: organizationId }, data: { reportLocked: own as unknown as Prisma.InputJsonValue } });
      await tx.auditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          action: 'ORG_REPORT_LOCKS_UPDATED',
          entityType: 'Organization',
          entityId: organizationId,
          reason: 'تعديل التقارير المقفولة على مؤسسة معينة',
          metadata: {
            platformAdminId: adminId,
            from: before.hidden as unknown as Prisma.InputJsonValue,
            to: own as unknown as Prisma.InputJsonValue,
          },
        },
      });
    });
    return this.readLockedForOrganization(organizationId);
  }

  async update(adminId: string, dto: UpdateReportSwitchesDto) {
    const hidden = [...new Set(dto.hidden)];
    const before = await this.read();
    const saved = await this.prisma.$transaction(async (tx) => {
      const row = await tx.reportSettings.upsert({
        where: { id: REPORT_SETTINGS_ID },
        create: { id: REPORT_SETTINGS_ID, hidden: hidden as unknown as Prisma.InputJsonValue, updatedBy: adminId },
        update: { hidden: hidden as unknown as Prisma.InputJsonValue, updatedBy: adminId },
      });
      await tx.auditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          action: 'REPORT_SWITCHES_UPDATED',
          entityType: 'ReportSettings',
          entityId: REPORT_SETTINGS_ID,
          reason: 'تعديل التقارير اللي تظهر للمؤسسة',
          metadata: {
            platformAdminId: adminId,
            from: before.hidden as unknown as Prisma.InputJsonValue,
            to: hidden as unknown as Prisma.InputJsonValue,
          },
        },
      });
      return row;
    });
    return { hidden: readHidden(saved.hidden), keys: REPORT_KEYS.map((key) => ({ key, label: REPORT_LABELS[key] })) };
  }
}
