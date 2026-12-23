import { BadRequestException, Injectable } from '@nestjs/common';
import { AuditActorType, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  DEFAULT_NAV,
  NAV_ITEM_IDS,
  NAV_ITEM_LABELS,
  NAV_TARGETS,
  SITE_NAV_ID,
  isNavItemId,
  type NavItem,
  type NavItemId,
} from './site-nav.defaults';
import type { UpdateSiteNavDto } from './site-nav.dto';
import { invalidatePublicCache } from '../common/public-cache';

/** How long a visitor's browser may keep the header: short, so a word he changes shows up on the next visit. */
export const SITE_NAV_CACHE_SECONDS = 60;

/**
 * Reads one stored list into a whole list: the order he saved, the words he wrote, and the switch on each one. An id the
 * code no longer knows is dropped instead of rendered as a link to nowhere, and an item the code added after he saved is
 * appended with its default word, so a new link appears without him having to save the panel again.
 */
function readItems(value: Prisma.JsonValue | null | undefined): NavItem[] {
  const stored: NavItem[] = [];
  if (Array.isArray(value)) {
    for (const row of value) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
      const record = row as Prisma.JsonObject;
      if (!isNavItemId(record.id) || stored.some((item) => item.id === record.id)) continue;
      const label = String(record.label ?? '').trim();
      if (!label) continue;
      stored.push({ id: record.id, label: label.slice(0, 24), enabled: record.enabled !== false });
    }
  }
  for (const fallback of DEFAULT_NAV) {
    if (!stored.some((item) => item.id === fallback.id)) stored.push({ ...fallback });
  }
  return stored;
}

/**
 * The header's links. He writes the words and the order in the panel; the destinations are pages of this site and stay
 * in the code. One row with a fixed id, and a missing row reads as the defaults, so the header always renders.
 */
@Injectable()
export class SiteNavService {
  constructor(private readonly prisma: PrismaService) {}

  /** What the pages read: the items that show, in his order, each with the page it opens. */
  async read(): Promise<{ id: NavItemId; label: string; href: string }[]> {
    const row = await this.prisma.siteNavSettings.findUnique({ where: { id: SITE_NAV_ID } });
    return readItems(row?.items)
      .filter((item) => item.enabled)
      .map((item) => ({ id: item.id, label: item.label, href: NAV_TARGETS[item.id] }));
  }

  /** What the panel reads: every item, shown or not, with the page it opens and what the panel calls it. */
  async readForAdmin() {
    const row = await this.prisma.siteNavSettings.findUnique({ where: { id: SITE_NAV_ID } });
    return {
      items: readItems(row?.items).map((item) => ({ ...item, href: NAV_TARGETS[item.id], title: NAV_ITEM_LABELS[item.id] })),
      updatedAt: row?.updatedAt ?? null,
    };
  }

  /** One save from the panel: the whole list, in order. Every save is in the audit log. */
  async update(adminId: string, dto: UpdateSiteNavDto) {
    const seen = new Set<NavItemId>();
    const items: NavItem[] = [];
    for (const row of dto.items) {
      if (seen.has(row.id)) throw new BadRequestException('العنصر مكرر في الناف بار.');
      seen.add(row.id);
      items.push({ id: row.id, label: row.label.trim(), enabled: row.enabled });
    }
    if (!items.some((item) => item.enabled)) throw new BadRequestException('سيب عنصر واحد على الأقل ظاهر في الناف بار.');
    const before = await this.readForAdmin();
    const saved = await this.prisma.$transaction(async (tx) => {
      const row = await tx.siteNavSettings.upsert({
        where: { id: SITE_NAV_ID },
        create: { id: SITE_NAV_ID, items: items as unknown as Prisma.InputJsonValue, updatedBy: adminId },
        update: { items: items as unknown as Prisma.InputJsonValue, updatedBy: adminId },
      });
      await tx.auditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          action: 'SITE_NAV_UPDATED',
          entityType: 'SiteNavSettings',
          entityId: SITE_NAV_ID,
          reason: 'تعديل روابط الناف بار وترتيبها',
          metadata: {
            platformAdminId: adminId,
            from: before.items as unknown as Prisma.InputJsonValue,
            to: items as unknown as Prisma.InputJsonValue,
          },
        },
      });
      return row;
    });
    invalidatePublicCache();
    return { items: readItems(saved.items).map((item) => ({ ...item, href: NAV_TARGETS[item.id], title: NAV_ITEM_LABELS[item.id] })) };
  }
}

export { NAV_ITEM_IDS };
