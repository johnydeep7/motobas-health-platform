import { indexBlocks, type SpecialtyItem } from '../_lib/specialty-index';

export type { SpecialtyItem };

/**
 * The speciality index: every speciality the directory actually holds a place in today, with how many places it holds,
 * under three human groups plus the kinds of place. It is plain links, so the page needs no script to work, and it only
 * appears while the owner's speciality switch is on. A speciality with no place today is not offered, so a patient never
 * lands on an empty page.
 *
 * Nothing here is folded away: the whole index is on the page at every width, because a visitor who has to open
 * «المزيد» to find «عظام» is a visitor the index failed. The organisation is what keeps it readable instead — a quiet
 * heading per group, one row per speciality, the count set small and muted at the end of the row rather than in a pill.
 *
 * This is the one place a speciality or a place type is chosen on the directory: the filter panel below it carries the
 * search box, «مفتوح دلوقتي» and the village, and does not repeat this index.
 */
export default function SpecialtyIndex({ items, active, activeNameAr }: {
  items: SpecialtyItem[];
  active: string;
  activeNameAr: string;
}) {
  if (!items.length) return null;
  const blocks = indexBlocks(items);
  return <nav className="specialty-index" aria-label="التخصصات" data-specialty-index>
    <div className="index-head">
      <h3 className="index-title">التخصص</h3>
      <a className="index-all" href="/directory" data-specialty-link="all">كل التخصصات</a>
    </div>
    <div className="index-blocks">
      {blocks.map((block) => <section className="index-block" key={block.title} data-index-block={block.title}>
        <h4 className="index-block-title">{block.title}</h4>
        <ul className="index-list">
          {block.items.map((item) => <li key={item.key}>
            <a href={`/directory?group=${encodeURIComponent(item.key)}`}
              aria-current={active === item.key ? 'page' : undefined}
              data-specialty-link={item.key}>
              <span className="t">{item.nameAr}</span><span className="n">{item.count}</span>
            </a>
          </li>)}
        </ul>
      </section>)}
    </div>
    {active && activeNameAr && <p className="note index-active" data-specialty-active>بتشوف تخصص «{activeNameAr}» بس. <a href="/directory">شوف كل التخصصات</a></p>}
  </nav>;
}
