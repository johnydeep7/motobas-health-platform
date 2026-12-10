import { BadRequestException, Injectable } from '@nestjs/common';
import { AuditActorType, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ContactLineDto, UpdateSiteContactDto, WA_DIGITS } from './site-contact.dto';

/** The one row. A fixed id means there is never a second set of details to wonder about. */
const SETTINGS_ID = 'site';
/** How long a visitor's browser may keep the details: short, so a number he adds shows up on the next visit. */
export const SITE_CONTACT_CACHE_SECONDS = 60;

export type SiteContact = {
  publicEmail: string | null;
  publicPhone: string | null;
  publicWhatsapp: string | null;
  extraLines: ContactLineDto[];
};

const EMPTY: SiteContact = { publicEmail: null, publicPhone: null, publicWhatsapp: null, extraLines: [] };

/** Anything that is not a list of {label, value} strings is dropped instead of being handed to a page. */
function readLines(value: Prisma.JsonValue | null | undefined): ContactLineDto[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((row): row is Prisma.JsonObject => !!row && typeof row === 'object' && !Array.isArray(row))
    .map((row) => ({ label: String(row.label ?? '').trim(), value: String(row.value ?? '').trim() }))
    .filter((row) => row.label && row.value)
    .slice(0, 6);
}

/**
 * Where the site gets its own contact details. The owner writes them in the panel, so adding a phone number or a
 * WhatsApp link is something he does himself, and a field he leaves empty is simply not on the page.
 */
@Injectable()
export class SiteContactService {
  constructor(private readonly prisma: PrismaService) {}

  /** What the pages and the footer read. Missing row and cleared fields both come back as empty, never as a guess. */
  async read(): Promise<SiteContact> {
    const row = await this.prisma.siteContactSettings.findUnique({ where: { id: SETTINGS_ID } });
    if (!row) return EMPTY;
    return {
      publicEmail: row.publicEmail ?? null,
      publicPhone: row.publicPhone ?? null,
      publicWhatsapp: row.whatsappNumber ?? null,
      extraLines: readLines(row.extraLines),
    };
  }

  /** What the panel reads, with the count of phones that will get an alert, so he can see the alerts are set up. */
  async readForAdmin() {
    const [settings, devices] = await Promise.all([
      this.read(),
      this.prisma.platformAdminDeviceToken.count(),
    ]);
    return { ...settings, devices };
  }

  /**
   * One save from the panel. Only the fields in the request change, every change is in the audit log, and the
   * WhatsApp number is stored as the digits the wa.me link needs.
   */
  async update(adminId: string, dto: UpdateSiteContactDto): Promise<SiteContact> {
    const whatsapp = dto.publicWhatsapp === undefined ? undefined : (dto.publicWhatsapp ?? '').replace(/[^\d]/g, '');
    if (whatsapp && !WA_DIGITS.test(whatsapp)) {
      throw new BadRequestException('رقم الواتساب لازم يكون بالكود الدولي، أرقام بس (مثال: 201012345678).');
    }
    const before = await this.read();
    const data: Prisma.SiteContactSettingsUpdateInput = { updatedBy: adminId };
    if (dto.publicEmail !== undefined) data.publicEmail = (dto.publicEmail ?? '').trim() || null;
    if (dto.publicPhone !== undefined) data.publicPhone = (dto.publicPhone ?? '').trim() || null;
    if (whatsapp !== undefined) data.whatsappNumber = whatsapp || null;
    if (dto.extraLines !== undefined) {
      data.extraLines = (dto.extraLines ?? [])
        .map((line) => ({ label: line.label.trim(), value: line.value.trim() }))
        .filter((line) => line.label && line.value)
        .slice(0, 6);
    }
    const after = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.siteContactSettings.upsert({
        where: { id: SETTINGS_ID },
        create: {
          id: SETTINGS_ID,
          publicEmail: data.publicEmail as string | null ?? null,
          publicPhone: data.publicPhone as string | null ?? null,
          whatsappNumber: data.whatsappNumber as string | null ?? null,
          extraLines: (data.extraLines ?? []) as Prisma.InputJsonValue,
          updatedBy: adminId,
        },
        update: data,
      });
      await tx.auditLog.create({ data: {
        actorType: AuditActorType.ADMIN,
        action: 'SITE_CONTACT_UPDATED',
        entityType: 'SiteContactSettings',
        entityId: SETTINGS_ID,
        reason: 'تعديل بيانات التواصل الظاهرة على الموقع',
        metadata: { platformAdminId: adminId, from: before as unknown as Prisma.InputJsonValue, to: {
          publicEmail: saved.publicEmail, publicPhone: saved.publicPhone, publicWhatsapp: saved.whatsappNumber,
          extraLines: readLines(saved.extraLines),
        } as unknown as Prisma.InputJsonValue },
      } });
      return saved;
    });
    return {
      publicEmail: after.publicEmail ?? null,
      publicPhone: after.publicPhone ?? null,
      publicWhatsapp: after.whatsappNumber ?? null,
      extraLines: readLines(after.extraLines),
    };
  }
}
