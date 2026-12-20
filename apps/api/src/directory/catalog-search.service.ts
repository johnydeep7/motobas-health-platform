import { Injectable } from '@nestjs/common';
import { OrganizationType } from '../generated/prisma/client';
import { matchesArabicQuery } from '../common/arabic-search';
import { PrismaService } from '../prisma/prisma.service';
import { publicListingWhere } from './listing-visibility';

/**
 * «عند مين الدوا ده؟» — a patient types the name of a medicine or a test and sees the pharmacies and labs that
 * list it. The catalog is already there: a facility fills its items on its own page, so this reads what the owners
 * published and nothing else. An item the facility hid stays hidden, and a place the owner took off the site takes
 * its items with it.
 */

/** The kinds of place whose catalog a patient can search. A clinic's items are its services, searched elsewhere. */
const CATALOG_PLACE_TYPES = [OrganizationType.PHARMACY, OrganizationType.LABORATORY, OrganizationType.RADIOLOGY];

/**
 * The read is bounded: a catalog is small next to the directory, and a query must not turn into a full scan of every
 * item ever typed in. The bound is on the rows read, not on the answer, and the answer is capped too.
 */
const MAX_ROWS_READ = 4000;
const MAX_RESULTS = 40;

export type CatalogHit = {
  id: string;
  nameAr: string;
  categoryAr: string | null;
  price: number | null;
  currency: string;
  isAvailable: boolean;
  place: { listingId: string; nameAr: string; kind: string; villageNameAr: string; href: string };
};

@Injectable()
export class CatalogSearchService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * A query shorter than two letters answers nothing: one letter matches half the catalog, and the page says so
   * instead of pretending there is no such medicine.
   */
  async search(rawQuery: string): Promise<{ query: string; count: number; items: CatalogHit[] }> {
    const query = (rawQuery ?? '').trim();
    if (query.length < 2) return { query, count: 0, items: [] };

    const rows = await this.prisma.facilityItem.findMany({
      where: {
        isVisible: true,
        branch: {
          isActive: true,
          organization: {
            type: { in: CATALOG_PLACE_TYPES },
            // The place has to be on the site: its own page is where the patient reads the rest and calls.
            directoryListings: { some: publicListingWhere() },
          },
        },
      },
      select: {
        id: true,
        nameAr: true,
        categoryAr: true,
        price: true,
        currency: true,
        isAvailable: true,
        branch: {
          select: {
            organization: {
              select: {
                name: true,
                directoryListings: {
                  where: publicListingWhere(),
                  select: { id: true, nameAr: true, kind: true, villageNameAr: true },
                  take: 1,
                },
              },
            },
          },
        },
      },
      orderBy: { nameAr: 'asc' },
      take: MAX_ROWS_READ,
    });

    const hits: Array<{ rank: number; hit: CatalogHit }> = [];
    for (const row of rows) {
      const listing = row.branch.organization.directoryListings[0];
      if (!listing) continue;
      const byName = matchesArabicQuery(row.nameAr, query);
      const byCategory = row.categoryAr ? matchesArabicQuery(row.categoryAr, query) : false;
      if (!byName && !byCategory) continue;
      hits.push({
        rank: byName ? 0 : 1,
        hit: {
          id: row.id,
          nameAr: row.nameAr,
          categoryAr: row.categoryAr,
          price: row.price === null ? null : Number(row.price),
          currency: row.currency,
          isAvailable: row.isAvailable,
          place: {
            listingId: listing.id,
            nameAr: listing.nameAr || row.branch.organization.name,
            kind: listing.kind,
            villageNameAr: listing.villageNameAr,
            href: `/directory/place/${listing.id}`,
          },
        },
      });
    }

    // A name match comes before a category match, something the place has now before something it does not, and the
    // rest keep the catalog's own order so the same query always answers the same list.
    hits.sort((a, b) => a.rank - b.rank || Number(b.hit.isAvailable) - Number(a.hit.isAvailable));
    const items = hits.slice(0, MAX_RESULTS).map((row) => row.hit);
    return { query, count: items.length, items };
  }
}
