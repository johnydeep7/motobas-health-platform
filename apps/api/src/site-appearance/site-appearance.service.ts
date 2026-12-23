import { BadRequestException, Injectable } from '@nestjs/common';
import { AuditActorType, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { contrastRatio } from './contrast';
import {
  APPEARANCE_CONTRAST,
  APPEARANCE_LABELS,
  DEFAULT_APPEARANCE,
  SITE_APPEARANCE_ID,
  type AppearanceKey,
  type SiteAppearance,
} from './site-appearance.defaults';
import type { UpdateSiteAppearanceDto } from './site-appearance.dto';
import { invalidatePublicCache } from '../common/public-cache';

/** How long a visitor's browser may keep the colours: short, so a colour he saves shows up on the next visit. */
export const SITE_APPEARANCE_CACHE_SECONDS = 60;

const KEYS: AppearanceKey[] = ['brandColor', 'brandDarkColor', 'accentColor', 'pageColor', 'bandColor', 'gradientStart', 'gradientEnd'];

/** '#0f6b66' and '0F6B66' both become '#0F6B66', so the row never holds two spellings of one colour. */
const normalise = (value: string) => `#${value.replace('#', '').toUpperCase()}`;

const isHex = (value: unknown): value is string => typeof value === 'string' && /^#?[0-9a-fA-F]{6}$/.test(value);

/**
 * The site's colours and logo. He picks them in «تحكم الموقع», the pages read them as CSS custom properties, and a
 * colour that would make text unreadable is refused with the ratio it failed rather than shipped.
 */
@Injectable()
export class SiteAppearanceService {
  constructor(private readonly prisma: PrismaService) {}

  /** What the pages read: his colours, or the ones the site ships with for anything he never set. */
  async read(): Promise<SiteAppearance> {
    const row = await this.prisma.siteAppearanceSettings.findUnique({ where: { id: SITE_APPEARANCE_ID } });
    const look: SiteAppearance = { ...DEFAULT_APPEARANCE };
    if (!row) return look;
    for (const key of KEYS) if (isHex(row[key])) look[key] = normalise(row[key]);
    look.logoUrl = row.logoUrl ?? null;
    return look;
  }

  /** What the panel reads: his values, the defaults beside them, and the measured ratio of each choice. */
  async readForAdmin() {
    const look = await this.read();
    return {
      ...look,
      defaults: DEFAULT_APPEARANCE,
      labels: APPEARANCE_LABELS,
      contrast: KEYS.map((key) => ({
        key,
        against: APPEARANCE_CONTRAST[key].against,
        ratio: contrastRatio(look[key], APPEARANCE_CONTRAST[key].against),
        min: APPEARANCE_CONTRAST[key].min,
      })),
    };
  }

  /** One save from the panel. Every colour is measured against the text it carries before anything is written. */
  async update(adminId: string, dto: UpdateSiteAppearanceDto) {
    const before = await this.read();
    const next: SiteAppearance = { ...before };
    for (const key of KEYS) {
      const raw = dto[key];
      if (raw === undefined) continue;
      if (raw === null || raw === '') {
        next[key] = DEFAULT_APPEARANCE[key];
        continue;
      }
      const value = normalise(raw);
      const rule = APPEARANCE_CONTRAST[key];
      const ratio = contrastRatio(value, rule.against);
      if (ratio < rule.min) throw new BadRequestException(`${rule.why} اللون ده بيطلع ${ratio}:1.`);
      next[key] = value;
    }
    if (dto.logoUrl !== undefined) next.logoUrl = dto.logoUrl ? dto.logoUrl.trim() : null;

    const data: Prisma.SiteAppearanceSettingsUpdateInput = {
      updatedBy: adminId,
      brandColor: next.brandColor,
      brandDarkColor: next.brandDarkColor,
      accentColor: next.accentColor,
      pageColor: next.pageColor,
      bandColor: next.bandColor,
      gradientStart: next.gradientStart,
      gradientEnd: next.gradientEnd,
      logoUrl: next.logoUrl,
    };
    await this.prisma.$transaction(async (tx) => {
      await tx.siteAppearanceSettings.upsert({
        where: { id: SITE_APPEARANCE_ID },
        create: { id: SITE_APPEARANCE_ID, ...data } as Prisma.SiteAppearanceSettingsCreateInput,
        update: data,
      });
      await tx.auditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          action: 'SITE_APPEARANCE_UPDATED',
          entityType: 'SiteAppearanceSettings',
          entityId: SITE_APPEARANCE_ID,
          reason: 'تعديل ألوان الموقع والشعار',
          metadata: {
            platformAdminId: adminId,
            from: before as unknown as Prisma.InputJsonValue,
            to: next as unknown as Prisma.InputJsonValue,
          },
        },
      });
    });
    invalidatePublicCache();
    return this.readForAdmin();
  }
}
