import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SPECIALTY_GROUPS, buildSpecialtyMatcher, type SpecialtyGroup, type SpecialtyNode } from '../common/specialty-groups';

/**
 * The list of sections a patient can choose, as the database holds it.
 *
 * The seed in `common/specialty-groups.ts` is written into the `specialties` table by a migration, and the admin panel
 * owns it from then on: the owner adds, renames, reorders, hides and deletes sections himself, and every surface that
 * offers a section reads this list, so the home grid, the index and the app can never disagree about what exists.
 *
 * Two safety nets, both deliberate:
 * - an empty table falls back to the seed, so a database that has not been seeded yet still shows the full taxonomy
 *   instead of an empty grid;
 * - the rows are cached for a minute, so a page that asks for the list twice in one request does not hit the database
 *   twice, and an edit in the panel reaches every page within the minute.
 */
@Injectable()
export class SpecialtyTaxonomyService {
  private cache: { at: number; nodes: SpecialtyNode[] } | null = null;
  private static readonly TTL_MS = 60_000;

  constructor(private readonly prisma: PrismaService) {}

  /** Every section a patient can choose, in the order the owner put them in. */
  async nodes(): Promise<SpecialtyNode[]> {
    if (this.cache && Date.now() - this.cache.at < SpecialtyTaxonomyService.TTL_MS) return this.cache.nodes;
    const rows = await this.prisma.specialty
      .findMany({
        where: { isActive: true },
        orderBy: [{ sortOrder: 'asc' }, { nameAr: 'asc' }],
        select: { key: true, nameAr: true, aliases: true, kind: true, sortOrder: true },
      })
      .catch(() => []);
    const nodes: SpecialtyNode[] = rows.length
      ? rows.map((row) => ({
          key: row.key,
          nameAr: row.nameAr,
          aliases: row.aliases ?? [],
          kind: row.kind === 'PLACE_TYPE' ? ('PLACE_TYPE' as const) : ('SPECIALITY' as const),
          sortOrder: row.sortOrder,
        }))
      : SPECIALTY_GROUPS;
    this.cache = { at: Date.now(), nodes };
    return nodes;
  }

  /**
   * The matcher that turns a place's own label into the section it belongs to. Built from the owner's list, so a
   * section he adds in the panel starts collecting the places that carry its words straight away.
   */
  async matcher(): Promise<(specialtyAr: string) => SpecialtyGroup | null> {
    return buildSpecialtyMatcher(await this.nodes());
  }

  /** Called after an edit in the panel, so the next page sees it rather than waiting out the minute. */
  forget(): void {
    this.cache = null;
  }
}
