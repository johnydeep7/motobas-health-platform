import { BadRequestException, Injectable } from '@nestjs/common';
import { AuditActorType, Prisma } from '../generated/prisma/client';
import {
  SITE_TEXTS,
  SITE_TEXT_GROUP_AR,
  SITE_TEXT_GROUPS,
  SITE_TEXT_DEFAULTS,
  isSiteTextKey,
  type SiteTextGroup,
} from '@motobas/contracts';
import { PrismaService } from '../prisma/prisma.service';
import type { UpdateSiteTextsDto } from './site-texts.dto';

/** How long a reader may keep the words: short, so a save he makes shows on the next visit. */
export const SITE_TEXTS_CACHE_MS = 60_000;

/** One sentence as the panel draws it: the key it is stored under, what it is called, and both versions. */
export type AdminTextRow = {
  key: string;
  label: string;
  defaultAr: string;
  textAr: string;
  isOverridden: boolean;
};

@Injectable()
export class SiteTextsService {
  private cached: { at: number; texts: Record<string, string> } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Every sentence a page renders, with what the owner wrote winning over what the code ships. A key he never touched is
   * not in the database at all, so this is one small read plus the defaults — no migration when a page gains a line.
   */
  async readPublic(): Promise<{ texts: Record<string, string> }> {
    const now = Date.now();
    if (this.cached && now - this.cached.at < SITE_TEXTS_CACHE_MS) return { texts: this.cached.texts };
    const rows = await this.prisma.siteText.findMany({ select: { key: true, textAr: true } });
    const texts: Record<string, string> = { ...SITE_TEXT_DEFAULTS };
    for (const row of rows) {
      if (!isSiteTextKey(row.key)) continue;
      const value = (row.textAr ?? '').trim();
      if (value) texts[row.key] = value;
    }
    this.cached = { at: now, texts };
    return { texts };
  }

  /** The panel's copy: every group with every line, both the shipped words and the ones in force. */
  async readForAdmin() {
    const rows = await this.prisma.siteText.findMany();
    const saved = new Map(rows.map((row) => [row.key, (row.textAr ?? '').trim()]));
    return {
      groups: SITE_TEXT_GROUPS.map((group: SiteTextGroup) => ({
        group,
        labelAr: SITE_TEXT_GROUP_AR[group],
        items: SITE_TEXTS.filter((entry) => entry.group === group).map<AdminTextRow>((entry) => {
          const value = saved.get(entry.key) ?? '';
          return {
            key: entry.key,
            label: entry.label,
            defaultAr: entry.defaultAr,
            textAr: value || entry.defaultAr,
            isOverridden: Boolean(value),
          };
        }),
      })),
      totals: {
        keys: SITE_TEXTS.length,
        overridden: rows.filter((row) => (row.textAr ?? '').trim()).length,
      },
    };
  }

  /**
   * One save. Only the lines he touched are written, each one is its own change-log row with the words before and after,
   * and an empty text deletes the row — which is how a line goes back to the sentence the code ships.
   */
  async update(adminId: string, dto: UpdateSiteTextsDto) {
    const reason = typeof dto.reason === 'string' && dto.reason.trim() ? dto.reason.trim() : null;
    const rows = await this.prisma.siteText.findMany();
    const saved = new Map(rows.map((row) => [row.key, (row.textAr ?? '').trim()]));

    const writes: Array<{ key: string; from: string; to: string }> = [];
    for (const incoming of dto.texts ?? []) {
      if (!isSiteTextKey(incoming.key)) throw new BadRequestException('فيه نص مش معروف في المنصة.');
      const before = saved.get(incoming.key) ?? SITE_TEXT_DEFAULTS[incoming.key];
      const next = (incoming.textAr ?? '').trim() || SITE_TEXT_DEFAULTS[incoming.key];
      if (next === before) continue;
      writes.push({ key: incoming.key, from: before, to: next });
    }
    if (!writes.length) return { ...(await this.readForAdmin()), changed: 0 };

    await this.prisma.$transaction(async (tx) => {
      for (const write of writes) {
        const cleared = write.to === SITE_TEXT_DEFAULTS[write.key];
        if (cleared) {
          await tx.siteText.deleteMany({ where: { key: write.key } });
        } else {
          await tx.siteText.upsert({
            where: { key: write.key },
            create: { key: write.key, textAr: write.to, updatedBy: adminId },
            update: { textAr: write.to, updatedBy: adminId },
          });
        }
        await tx.auditLog.create({
          data: {
            actorType: AuditActorType.ADMIN,
            action: 'SITE_TEXT_UPDATED',
            entityType: 'SiteText',
            entityId: write.key,
            reason,
            metadata: {
              platformAdminId: adminId,
              field: 'textAr',
              from: write.from as Prisma.InputJsonValue,
              to: write.to as Prisma.InputJsonValue,
              backToDefault: cleared,
            },
          },
        });
      }
    });

    this.cached = null;
    return { ...(await this.readForAdmin()), changed: writes.length };
  }
}
