import { indexBlocks, type SpecialtyItem } from '../_lib/specialty-index';

export type { SpecialtyItem };

/**
 * The speciality index: every section the town has, under three human groups plus the kinds of place, with how many
 * places each one holds today. It is plain links, so the page needs no script to work, and it only appears while the
 * owner's speciality switch is on.
 *
 * The list is the whole taxonomy, not only the busy part: a patient looking for «علاج طبيعي» finds it on a day when
 * nobody practises it here yet, and the row simply carries no number. A section with nothing in it is never hidden and
 * never printed as «٠» — it opens a page that says plainly that nothing is listed there yet and points to the nearest
 * section that has places.
 *
 * Nothing here is folded away: the whole index is on the page at every width, because a visitor who has to open
 * «المزيد» to find «عظام» is a visitor the index failed. The organisation is what keeps it readable instead — a quiet
 * heading per group, one row per speciality, the count set small and muted at the end of the row rather than in a pill.
 *
 * This is the one place a speciality or a place type is chosen on the directory: the filter panel below it carries the
 * search box, «مفتوح الآن» and the village, and does not repeat this index. The way back to «كل التخصصات» sits in the
 * line above, with the count, so the index itself is nothing but its groups.
 */
export default function SpecialtyIndex({ items, active, activeNameAr }: {
  items: SpecialtyItem[];
  active: string;
  activeNameAr: string;
}) {
  if (!items.length) return null;
  const blocks = indexBlocks(items);
  return <nav className="specialty-index" aria-label="التخصصات" data-specialty-index>
    <div className="index-blocks">
      {blocks.map((block) => <section className="index-block" key={block.title} data-index-block={block.title}>
        <h4 className="index-block-title">{block.title}</h4>
        <ul className="index-list">
          {block.items.map((item) => <li key={item.key}>
            <a href={`/directory?group=${encodeURIComponent(item.key)}`}
              aria-current={active === item.key ? 'page' : undefined}
              data-specialty-link={item.key}>
              <span className="t">{item.nameAr}</span><span className="n">{item.count > 0 ? item.count.toLocaleString('ar-EG') : 'مفيش دلوقتي'}</span>
            </a>
          </li>)}
        </ul>
      </section>)}
    </div>
    {active && activeNameAr && <p className="note index-active" data-specialty-active>أنت تعرض تخصص «{activeNameAr}» فقط. <a href="/directory">اعرض كل التخصصات</a></p>}
  </nav>;
}
