import directoryScreen, { directoryPageMetadata } from './screen';

export const dynamic = 'force-dynamic';

type SearchParams = Promise<{
  specialty?: string;
  village?: string;
  kind?: string;
  q?: string;
  open?: string;
  group?: string;
  day?: string;
}>;

export async function generateMetadata() {
  return directoryPageMetadata(1);
}

/** The directory's first page: the first screenful of places, and a link to the next one. */
export default async function DirectoryPage({ searchParams }: { searchParams: SearchParams }) {
  return directoryScreen(await searchParams, 1);
}
