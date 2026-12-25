import { Injectable } from '@nestjs/common';
import { AuditActorType, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { LEGAL_DOCS, LEGAL_SETTINGS_ID, type LegalDocKey } from './legal-settings.defaults';
import type { UpdateLegalSettingsDto } from './legal-settings.dto';

/** One page that moved in a save: what it is called, what it was, and what it became. */
type FieldChange = { field: LegalDocKey; from: boolean; to: boolean };

const text = (value: string | null | undefined): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
};

/**
 * Which legal pages the site shows.
 *
 * The words of every page live in the texts table (see `packages/contracts/src/texts.ts`), so this table holds only the
 * one thing that is not a sentence: whether the page is published. A null column reads as published, which is what the
 * live site does today, and every save writes one audit row per page that actually moved with the value before, the
 * value after and the reason he typed.
 */
@Injectable()
export class LegalSettingsService {
  constructor(private readonly prisma: PrismaService) {}

  /** The three switches as the site reads them: a page with no saved value is published. */
  async read(): Promise<Record<LegalDocKey, boolean>> {
    const row = await this.prisma.legalSettings.findUnique({ where: { id: LEGAL_SETTINGS_ID } });
    return {
      privacy: row?.privacy ?? true,
      terms: row?.terms ?? true,
      deletion: row?.deletion ?? true,
    };
  }

  /** What a page asks before it draws: is this one published? */
  async isPublished(doc: LegalDocKey): Promise<boolean> {
    const values = await this.read();
    return values[doc];
  }

  /**
   * The panel's copy: the same three switches, plus what the shipped default is and when the row was last saved, so the
   * screen can say «مفتوحة افتراضيًا» instead of leaving him to guess.
   */
  async readForAdmin() {
    const row = await this.prisma.legalSettings.findUnique({ where: { id: LEGAL_SETTINGS_ID } });
    const pages = LEGAL_DOCS.map((doc) => ({
      doc,
      published: row?.[doc] ?? true,
      isDefault: row?.[doc] === null || row?.[doc] === undefined,
    }));
    return {
      pages,
      updatedAt: row?.updatedAt ?? null,
    };
  }

  /** One save. Only the pages the panel sent are touched, and a switch that did not move writes nothing. */
  async update(adminId: string, dto: UpdateLegalSettingsDto) {
    const before = await this.read();
    const reason = text(dto.reason);
    const changes: FieldChange[] = [];
    const update: Prisma.LegalSettingsUpdateInput = {};
    const create: Prisma.LegalSettingsCreateInput = { id: LEGAL_SETTINGS_ID };

    for (const doc of LEGAL_DOCS) {
      const incoming = dto[doc];
      if (incoming === undefined || incoming === before[doc]) continue;
      update[doc] = incoming;
      create[doc] = incoming;
      changes.push({ field: doc, from: before[doc], to: incoming });
    }

    if (!changes.length) return { ...(await this.readForAdmin()), changed: 0 };

    await this.prisma.$transaction(async (tx) => {
      await tx.legalSettings.upsert({
        where: { id: LEGAL_SETTINGS_ID },
        create: { ...create, updatedBy: adminId },
        update: { ...update, updatedBy: adminId },
      });
      for (const change of changes) {
        await tx.auditLog.create({
          data: {
            actorType: AuditActorType.ADMIN,
            action: 'LEGAL_PAGE_PUBLISHED',
            entityType: 'LegalSettings',
            entityId: change.field,
            reason,
            metadata: {
              platformAdminId: adminId,
              field: change.field,
              from: change.from,
              to: change.to,
            },
          },
        });
      }
    });

    return { ...(await this.readForAdmin()), changed: changes.length };
  }
}
