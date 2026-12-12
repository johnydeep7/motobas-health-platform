import { notFound } from 'next/navigation';
import directoryScreen, { directoryPageMetadata } from '../../screen';

export const dynamic = 'force-dynamic';

type Params = Promise<{ n: string }>;
type SearchParams = Promise<{ specialty?: string; village?: string; kind?: string; q?: string; open?: string; group?: string }>;

/** The page number in the address, or nothing when it is not a page number at all. */
function pageNumber(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= 2 ? n : null;
}

export async function generateMetadata({ params }: { params: Params }) {
  const n = pageNumber((await params).n);
  if (n === null) return { title: 'ميعادك', robots: { index: false, follow: true } };
  return directoryPageMetadata(n);
}

/** A later page of the directory. Its own address, so a crawler reads it as a page rather than as the first one again. */
export default async function DirectoryNumberedPage({ params, searchParams }: { params: Params; searchParams: SearchParams }) {
  const n = pageNumber((await params).n);
  if (n === null) notFound();
  return directoryScreen(await searchParams, n);
}
