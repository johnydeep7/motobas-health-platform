import { BadRequestException, Injectable } from '@nestjs/common';
import {
  WHATSAPP_MESSAGES,
  WHATSAPP_MESSAGE_KEYS,
  WHATSAPP_TEMPLATE_DEFAULTS,
  renderWhatsappMessage,
  whatsappTemplateProblem,
  whatsappTemplatesFrom,
  type WhatsappMessageKey,
} from '@motobas/contracts';
import { AuditActorType, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { UpdateWhatsappTemplatesDto } from './whatsapp.dto';

/** The one row. A fixed id means there is never a second set of templates to wonder about. */
export const WHATSAPP_SETTINGS_ID = 'whatsapp-messages';

/** The example values the panel's preview fills, so he reads the sentence a patient would. */
const PREVIEW_VALUES = {
  clinic: 'عيادة د. منى حسن سعد',
  branch: 'الفرع الرئيسي',
  specialty: 'أطفال',
  village: 'مطوبس',
  service: 'كشف أطفال',
  reference: 'MTB-9F2A7C4E10',
  when: 'الثلاثاء ٣٠ ديسمبر، ٥:٣٠ م',
  name: 'محمد',
  phone: '0100 441 9520',
  link: 'https://motobas-web.onrender.com/clinic/xxxx',
};

/**
 * «واتساب مباشر»: the words the site and the desk open WhatsApp with.
 *
 * The platform writes them once, here, and every page reads them; nothing is sent by the platform and nothing is
 * charged. A saved row wins over the shipped sentence field by field, so a template he never touched keeps the words
 * the code carries and a rollback cannot blank a message.
 */
@Injectable()
export class WhatsappService {
  constructor(private readonly prisma: PrismaService) {}

  /** The templates in force, for a public page that wants to draw a link. */
  async templates(): Promise<Record<WhatsappMessageKey, string>> {
    const row = await this.prisma.whatsappMessageSettings.findUnique({ where: { id: WHATSAPP_SETTINGS_ID } });
    return whatsappTemplatesFrom(this.savedOf(row?.templates));
  }

  /** What the panel shows: the sentence in force, the shipped one, and the holes each message can fill. */
  async readForAdmin() {
    const templates = await this.templates();
    return {
      templates,
      defaults: WHATSAPP_TEMPLATE_DEFAULTS,
      messages: WHATSAPP_MESSAGE_KEYS.map((key) => ({
        key,
        labelAr: WHATSAPP_MESSAGES[key].labelAr,
        descriptionAr: WHATSAPP_MESSAGES[key].descriptionAr,
        sender: WHATSAPP_MESSAGES[key].sender,
        tokens: WHATSAPP_MESSAGES[key].tokens,
        changed: templates[key] !== WHATSAPP_TEMPLATE_DEFAULTS[key],
      })),
    };
  }

  async update(adminId: string, dto: UpdateWhatsappTemplatesDto) {
    const current = await this.templates();
    const next: Partial<Record<WhatsappMessageKey, string | null>> = {};
    const changes: Array<{ key: WhatsappMessageKey; from: string; to: string }> = [];
    for (const key of WHATSAPP_MESSAGE_KEYS) {
      const sent = dto[key];
      if (sent === undefined) continue;
      const template = sent.trim();
      if (template) {
        const problem = whatsappTemplateProblem(key, template);
        if (problem) throw new BadRequestException({ code: 'WHATSAPP_TEMPLATE_INVALID', message: problem, key });
      }
      const effective = template || WHATSAPP_TEMPLATE_DEFAULTS[key];
      next[key] = template || null;
      if (effective !== current[key]) changes.push({ key, from: current[key], to: effective });
    }
    if (!Object.keys(next).length) return { ...(await this.readForAdmin()), changed: 0 };
    // Only the keys he wrote are stored: a row that never carried a template keeps reading the shipped sentence, so a
    // later change to the default reaches every site that never overrode it.
    const stored = { ...(this.savedOf((await this.row())?.templates) ?? {}) };
    for (const [key, value] of Object.entries(next)) {
      if (value) stored[key as WhatsappMessageKey] = value;
      else delete stored[key as WhatsappMessageKey];
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.whatsappMessageSettings.upsert({
        where: { id: WHATSAPP_SETTINGS_ID },
        create: { id: WHATSAPP_SETTINGS_ID, templates: stored as Prisma.InputJsonValue, updatedBy: adminId },
        update: { templates: stored as Prisma.InputJsonValue, updatedBy: adminId },
      });
      for (const change of changes) {
        await tx.auditLog.create({
          data: {
            actorType: AuditActorType.ADMIN,
            action: 'WHATSAPP_TEMPLATE_UPDATED',
            entityType: 'WhatsappMessageSettings',
            entityId: WHATSAPP_SETTINGS_ID,
            metadata: {
              platformAdminId: adminId,
              key: change.key,
              from: change.from,
              to: change.to,
            },
          },
        });
      }
    });
    return { ...(await this.readForAdmin()), changed: changes.length };
  }

  /** The panel's preview: the message as the person would send it, with example values in it. */
  preview(key: string, template?: string) {
    const messageKey = (WHATSAPP_MESSAGE_KEYS as readonly string[]).includes(key) ? (key as WhatsappMessageKey) : 'clinicIntro';
    const text = (template ?? '').trim() || WHATSAPP_TEMPLATE_DEFAULTS[messageKey];
    return { message: renderWhatsappMessage(text, PREVIEW_VALUES) };
  }

  private async row() {
    return this.prisma.whatsappMessageSettings.findUnique({ where: { id: WHATSAPP_SETTINGS_ID } });
  }

  /** A Json column read as the four keys, ignoring anything that is not a string. */
  private savedOf(value: Prisma.JsonValue | undefined): Partial<Record<WhatsappMessageKey, string>> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const out: Partial<Record<WhatsappMessageKey, string>> = {};
    for (const key of WHATSAPP_MESSAGE_KEYS) {
      const raw = (value as Record<string, unknown>)[key];
      if (typeof raw === 'string' && raw.trim()) out[key] = raw;
    }
    return out;
  }
}
