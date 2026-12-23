import { BadRequestException, Injectable } from '@nestjs/common';
import { AuditActorType, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { DIALABLE, EMAIL, UpdateSiteContactDto, WA_DIGITS, type ContactLineDto } from './site-contact.dto';
import { invalidatePublicCache } from '../common/public-cache';

/** The one row. A fixed id means there is never a second set of details to wonder about. */
const SETTINGS_ID = 'site';
/** How long a visitor's browser may keep the details: short, so a number he adds shows up on the next visit. */
export const SITE_CONTACT_CACHE_SECONDS = 60;
/** A list he can read at a glance. More than this is not a contact list, it is a page. */
const MAX_CHANNELS = 8;

/** The kinds of channel the site knows how to open. Anything else is refused instead of rendered as a dead link. */
export const CHANNEL_TYPES = ['whatsapp', 'telegram', 'phone', 'email', 'link'] as const;
export type ChannelType = (typeof CHANNEL_TYPES)[number];

export type ContactChannel = { id: string; type: ChannelType; label: string; value: string; enabled: boolean };

export type SiteContact = {
  publicEmail: string | null;
  publicPhone: string | null;
  publicWhatsapp: string | null;
  extraLines: ContactLineDto[];
  channels: ContactChannel[];
};

const EMPTY: SiteContact = { publicEmail: null, publicPhone: null, publicWhatsapp: null, extraLines: [], channels: [] };

/** Anything that is not a list of {label, value} strings is dropped instead of being handed to a page. */
function readLines(value: Prisma.JsonValue | null | undefined): ContactLineDto[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((row): row is Prisma.JsonObject => !!row && typeof row === 'object' && !Array.isArray(row))
    .map((row) => ({ label: String(row.label ?? '').trim(), value: String(row.value ?? '').trim() }))
    .filter((row) => row.label && row.value)
    .slice(0, 6);
}

const isChannelType = (value: unknown): value is ChannelType =>
  typeof value === 'string' && (CHANNEL_TYPES as readonly string[]).includes(value);

/** One channel as the panel sent it, cleaned: the WhatsApp number as the digits wa.me needs, everything else trimmed. */
function cleanChannel(row: Prisma.JsonObject, index: number): ContactChannel | null {
  if (!isChannelType(row.type)) return null;
  const label = String(row.label ?? '')
    .trim()
    .slice(0, 40);
  const raw = String(row.value ?? '')
    .trim()
    .slice(0, 200);
  if (!label || !raw) return null;
  const id =
    String(row.id ?? '')
      .trim()
      .slice(0, 40) || `${row.type}-${index}`;
  const value = row.type === 'whatsapp' ? raw.replace(/\D/g, '') : raw;
  return { id, type: row.type, label, value, enabled: row.enabled !== false };
}

function readChannels(value: Prisma.JsonValue | null | undefined): ContactChannel[] | null {
  if (!Array.isArray(value)) return null;
  const rows: ContactChannel[] = [];
  value.forEach((row, index) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return;
    const channel = cleanChannel(row as Prisma.JsonObject, index);
    if (channel && !rows.some((existing) => existing.id === channel.id)) rows.push(channel);
  });
  return rows.slice(0, MAX_CHANNELS);
}

/**
 * The list a row that predates the editor reads as: the three columns he saved before, and the lines he wrote himself.
 * That way the menu is populated the day this ships instead of asking him to type his own number again.
 */
function deriveChannels(row: {
  publicEmail: string | null;
  publicPhone: string | null;
  whatsappNumber: string | null;
  extraLines: Prisma.JsonValue | null;
}): ContactChannel[] {
  const rows: ContactChannel[] = [];
  if (row.whatsappNumber) rows.push({ id: 'whatsapp', type: 'whatsapp', label: 'واتساب', value: row.whatsappNumber, enabled: true });
  if (row.publicPhone) rows.push({ id: 'phone', type: 'phone', label: 'اتصال', value: row.publicPhone, enabled: true });
  if (row.publicEmail) rows.push({ id: 'email', type: 'email', label: 'البريد الإلكتروني', value: row.publicEmail, enabled: true });
  readLines(row.extraLines).forEach((line, index) =>
    rows.push({ id: `line-${index}`, type: 'link', label: line.label, value: line.value, enabled: true }),
  );
  return rows;
}

/** Why a value cannot be opened, or null when it can. The message is the one the panel shows him. */
export function channelProblem(channel: ContactChannel): string | null {
  switch (channel.type) {
    case 'whatsapp':
      return WA_DIGITS.test(channel.value) ? null : 'رقم الواتساب لازم يكون بالكود الدولي، أرقام بس (مثال: 201012345678).';
    case 'phone':
      return DIALABLE.test(channel.value) ? null : 'رقم التليفون مش صحيح. اكتبه زي 01012345678.';
    case 'email':
      return EMAIL.test(channel.value) ? null : 'البريد الإلكتروني مش صحيح.';
    case 'telegram':
      return /^@[A-Za-z0-9_]{3,32}$/.test(channel.value) || /^https?:\/\/(t\.me|telegram\.me)\/[A-Za-z0-9_+\-/]{1,64}$/i.test(channel.value)
        ? null
        : 'حساب التليجرام اكتبه بالشكل @name أو رابط t.me.';
    case 'link':
      return /^https?:\/\/[^\s]{4,}$/i.test(channel.value) ? null : 'الرابط لازم يبدأ بـ https://';
    default:
      return 'نوع القناة مش معروف.';
  }
}

/**
 * Where the site gets its own contact details and its channels. The owner writes them in the panel, so adding a phone
 * number, a Telegram account or a link is something he does himself, and a channel he switches off is simply not on the
 * page or in the menu.
 */
@Injectable()
export class SiteContactService {
  constructor(private readonly prisma: PrismaService) {}

  /** What the pages, the footer and the «تواصل» menu read. Missing row and cleared fields both come back empty. */
  async read(): Promise<SiteContact> {
    const row = await this.prisma.siteContactSettings.findUnique({ where: { id: SETTINGS_ID } });
    if (!row) return EMPTY;
    const extraLines = readLines(row.extraLines);
    const stored = readChannels(row.channels);
    const channels = (
      stored ??
      deriveChannels({
        publicEmail: row.publicEmail ?? null,
        publicPhone: row.publicPhone ?? null,
        whatsappNumber: row.whatsappNumber ?? null,
        extraLines: row.extraLines,
      })
    ).filter((channel) => channel.enabled);
    return {
      publicEmail: row.publicEmail ?? null,
      publicPhone: row.publicPhone ?? null,
      publicWhatsapp: row.whatsappNumber ?? null,
      extraLines,
      channels,
    };
  }

  /** What the panel reads, with the count of phones that will get an alert, so he can see the alerts are set up. */
  async readForAdmin() {
    const [row, devices] = await Promise.all([
      this.prisma.siteContactSettings.findUnique({ where: { id: SETTINGS_ID } }),
      this.prisma.platformAdminDeviceToken.count(),
    ]);
    const settings = await this.read();
    const stored = readChannels(row?.channels ?? null);
    return {
      ...settings,
      channels:
        stored ??
        (row
          ? deriveChannels({
              publicEmail: row.publicEmail ?? null,
              publicPhone: row.publicPhone ?? null,
              whatsappNumber: row.whatsappNumber ?? null,
              extraLines: row.extraLines,
            })
          : []),
      devices,
    };
  }

  /**
   * One save from the panel. Only the fields in the request change, every change is in the audit log, and the three
   * older columns are kept in step with the list so nothing that still reads them shows a number he removed.
   */
  async update(adminId: string, dto: UpdateSiteContactDto): Promise<SiteContact> {
    const whatsapp = dto.publicWhatsapp === undefined ? undefined : (dto.publicWhatsapp ?? '').replace(/[^\d]/g, '');
    if (whatsapp && !WA_DIGITS.test(whatsapp)) {
      throw new BadRequestException('رقم الواتساب لازم يكون بالكود الدولي، أرقام بس (مثال: 201012345678).');
    }
    let channels: ContactChannel[] | undefined;
    if (dto.channels !== undefined) {
      channels = [];
      for (const [index, row] of (dto.channels ?? []).entries()) {
        const channel = cleanChannel(row as unknown as Prisma.JsonObject, index);
        if (!channel) throw new BadRequestException('فيه قناة ناقصة: اكتب نوعها واسمها وقيمتها.');
        if (channels.some((existing) => existing.id === channel.id)) channel.id = `${channel.type}-${index}`;
        const problem = channelProblem(channel);
        if (problem) throw new BadRequestException(problem);
        channels.push(channel);
      }
      if (channels.length > MAX_CHANNELS) throw new BadRequestException(`أقصى عدد للقنوات ${MAX_CHANNELS}.`);
    }
    const before = await this.readForAdmin();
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
    if (channels !== undefined) {
      data.channels = channels as unknown as Prisma.InputJsonValue;
      // The three columns stay in step with the list: the first shown channel of each kind is the one the older
      // surfaces (the footer line, the page's mail link) read.
      const first = (type: ChannelType) => channels.find((channel) => channel.enabled && channel.type === type)?.value ?? null;
      data.publicEmail = first('email');
      data.publicPhone = first('phone');
      data.whatsappNumber = first('whatsapp');
    }
    const after = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.siteContactSettings.upsert({
        where: { id: SETTINGS_ID },
        create: {
          id: SETTINGS_ID,
          publicEmail: (data.publicEmail as string | null) ?? null,
          publicPhone: (data.publicPhone as string | null) ?? null,
          whatsappNumber: (data.whatsappNumber as string | null) ?? null,
          extraLines: (data.extraLines ?? []) as Prisma.InputJsonValue,
          channels: (channels ?? []) as Prisma.InputJsonValue,
          updatedBy: adminId,
        },
        update: data,
      });
      await tx.auditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          action: 'SITE_CONTACT_UPDATED',
          entityType: 'SiteContactSettings',
          entityId: SETTINGS_ID,
          reason: 'تعديل بيانات التواصل الظاهرة على الموقع',
          metadata: {
            platformAdminId: adminId,
            from: { ...before, devices: undefined } as unknown as Prisma.InputJsonValue,
            to: {
              publicEmail: saved.publicEmail,
              publicPhone: saved.publicPhone,
              publicWhatsapp: saved.whatsappNumber,
              extraLines: readLines(saved.extraLines),
              channels: readChannels(saved.channels) ?? [],
            } as unknown as Prisma.InputJsonValue,
          },
        },
      });
      return saved;
    });
    invalidatePublicCache();
    return {
      publicEmail: after.publicEmail ?? null,
      publicPhone: after.publicPhone ?? null,
      publicWhatsapp: after.whatsappNumber ?? null,
      extraLines: readLines(after.extraLines),
      channels: (readChannels(after.channels) ?? []).filter((channel) => channel.enabled),
    };
  }
}
