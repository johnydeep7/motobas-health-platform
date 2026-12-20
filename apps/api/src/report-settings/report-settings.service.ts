import { Injectable } from '@nestjs/common';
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

  async update(adminId: string, dto: UpdateReportSwitchesDto) {
    const hidden = [...new Set(dto.hidden)];
    const before = await this.read();
    const saved = await this.prisma.$transaction(async (tx) => {
      const row = await tx.reportSettings.upsert({
        where: { id: REPORT_SETTINGS_ID },
        create: { id: REPORT_SETTINGS_ID, hidden: hidden as unknown as Prisma.InputJsonValue, updatedBy: adminId },
        update: { hidden: hidden as unknown as Prisma.InputJsonValue, updatedBy: adminId },
      });
      await tx.auditLog.create({ data: {
        actorType: AuditActorType.ADMIN,
        action: 'REPORT_SWITCHES_UPDATED',
        entityType: 'ReportSettings',
        entityId: REPORT_SETTINGS_ID,
        reason: 'تعديل التقارير اللي تظهر للمؤسسة',
        metadata: { platformAdminId: adminId, from: before.hidden as unknown as Prisma.InputJsonValue, to: hidden as unknown as Prisma.InputJsonValue },
      } });
      return row;
    });
    return { hidden: readHidden(saved.hidden), keys: REPORT_KEYS.map((key) => ({ key, label: REPORT_LABELS[key] })) };
  }
}
