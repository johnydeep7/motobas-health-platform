import { Injectable } from '@nestjs/common';
import { AuditActorType, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { DirectoryListingsService } from '../directory/directory-listings.service';
import { invalidatePublicCache } from '../common/public-cache';
import { PAGE_KEY, UpdateSeoPageDto } from './seo-pages.dto';

/** The one row. A fixed id means there is never a second set of page words to wonder about. */
const SETTINGS_ID = 'seo';
/** How long a visitor's browser may keep a page's words: short, so a save in the panel shows on the next visit. */
export const SEO_PAGES_CACHE_SECONDS = 60;
/** A ceiling on the map: a hundred pages is more than the directory can hold, and a runaway save stops here. */
const MAX_PAGES = 600;

/**
 * One page's words as the site reads them. Every field is optional: a field the owner never wrote is the one the site
 * builds from the directory's data, and `isIndexable` false is the only value that changes what Google is told — a page
 * that has nothing to show. True is the default, so a row nobody saved never hides a real page.
 */
export type SeoPageOverride = {
  titleAr?: string;
  descriptionAr?: string;
  keywordsAr?: string;
  headingAr?: string;
  introAr?: string;
  isIndexable?: boolean;
};

export type SeoPagesPayload = { pages: Record<string, SeoPageOverride> };

const EMPTY: SeoPagesPayload = { pages: {} };

/** The fields that are text. `isIndexable` is the one boolean, so it is written on its own and never through here. */
type TextField = 'titleAr' | 'descriptionAr' | 'keywordsAr' | 'headingAr' | 'introAr';

/** Trims, drops empty strings, and keeps only the fields the panel can write. Anything else is not handed to a page. */
function cleanPage(raw: unknown): SeoPageOverride | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const row = raw as Record<string, unknown>;
  const out: SeoPageOverride = {};
  const text = (key: TextField, max: number) => {
    const value = row[key];
    if (typeof value !== 'string') return;
    const trimmed = value.trim().slice(0, max);
    if (trimmed) out[key] = trimmed;
  };
  text('titleAr', 120);
  text('descriptionAr', 320);
  text('keywordsAr', 300);
  text('headingAr', 120);
  text('introAr', 900);
  // Only a stored `false` changes anything. `true` is what an unset page already means, so it is not stored: the row
  // then holds the pages he actually changed, and «رجوع للافتراضي» is emptying one field rather than remembering a flag.
  if (row.isIndexable === false) out.isIndexable = false;
  return Object.keys(out).length ? out : null;
}

/**
 * The stored map, read once and cleaned. A row written by an older version, a hand-edited database or a half-finished
 * save all come back as a map of pages that are safe to render: unknown keys are dropped instead of being handed on.
 */
function readPages(value: Prisma.JsonValue | null | undefined): Record<string, SeoPageOverride> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, SeoPageOverride> = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!PAGE_KEY.test(key)) continue;
    const page = cleanPage(raw);
    if (page) out[key] = page;
    if (Object.keys(out).length >= MAX_PAGES) break;
  }
  return out;
}

/**
 * Every page's words, written by the owner in the panel.
 *
 * The site asks for this once per render of a collection page and merges it over the words it builds itself, so a page
 * he never touched costs one lookup and reads exactly as it did before this existed.
 */
@Injectable()
export class SeoPagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly listings: DirectoryListingsService,
  ) {}

  /**
   * The pages there are to write words for, with what each one knows about itself.
   *
   * The panel needs this before it can show a preview: a page's title and description are built from how many places it
   * holds and the nearest appointment, so the owner has to see the words the page says today, not an empty form. The
   * facts come from the directory's own read, and the words themselves are built by the site from the same code that
   * renders them, so a preview and a live page cannot drift.
   */
  async pagesIndex() {
    return this.listings.specialtyPageFacts();
  }

  /** What the pages read: only the pages he changed, with only the fields he filled. */
  async read(): Promise<SeoPagesPayload> {
    const row = await this.prisma.seoPageSettings.findUnique({ where: { id: SETTINGS_ID } });
    if (!row) return EMPTY;
    return { pages: readPages(row.pages) };
  }

  /** What the panel reads: the same map, plus when it was last written, so he can see his save landed. */
  async readForAdmin() {
    const row = await this.prisma.seoPageSettings.findUnique({ where: { id: SETTINGS_ID } });
    const pages = readPages(row?.pages);
    return { pages, updatedAt: row?.updatedAt ?? null, count: Object.keys(pages).length };
  }

  /**
   * One save from the panel: a page's words, replaced whole.
   *
   * Replacing the page rather than merging field by field is what makes «رجوع للافتراضي» possible: an empty field is a
   * field he cleared, and a page with nothing left is dropped from the map so it reads as the code's own words again.
   * Every save is in the audit log with what it was and what it became.
   */
  async update(adminId: string, dto: UpdateSeoPageDto): Promise<{ pages: Record<string, SeoPageOverride>; updatedAt: string | null }> {
    const before = await this.readForAdmin();
    const next: Record<string, SeoPageOverride> = { ...before.pages };
    const cleaned = cleanPage(dto);
    if (cleaned) next[dto.pageKey] = cleaned;
    else delete next[dto.pageKey];
    const saved = await this.prisma.$transaction(async (tx) => {
      const row = await tx.seoPageSettings.upsert({
        where: { id: SETTINGS_ID },
        create: { id: SETTINGS_ID, pages: next as unknown as Prisma.InputJsonValue, updatedBy: adminId },
        update: { pages: next as unknown as Prisma.InputJsonValue, updatedBy: adminId },
      });
      await tx.auditLog.create({
        data: {
          actorType: AuditActorType.ADMIN,
          action: 'SEO_PAGE_UPDATED',
          entityType: 'SeoPageSettings',
          entityId: dto.pageKey,
          reason: 'تعديل كلمات صفحة في ظهورها على جوجل',
          metadata: {
            platformAdminId: adminId,
            pageKey: dto.pageKey,
            from: (before.pages[dto.pageKey] ?? null) as Prisma.InputJsonValue,
            to: (next[dto.pageKey] ?? null) as Prisma.InputJsonValue,
          },
        },
      });
      return row;
    });
    invalidatePublicCache();
    return { pages: readPages(saved.pages), updatedAt: saved.updatedAt.toISOString() };
  }
}
