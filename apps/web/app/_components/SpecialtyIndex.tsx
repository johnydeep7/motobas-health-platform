import ChipRow from './ChipRow';

/**
 * The speciality index: every speciality the directory actually holds a place in today, with how many places it holds.
 * It is plain links, so the page needs no script to work, and it only appears while the owner's speciality switch is on.
 * A speciality with no place today is not offered, so a patient never lands on an empty page.
 *
 * This is the one place a speciality or a place type is chosen on the directory: the filter panel below it carries the
 * search box, «مفتوح دلوقتي» and the village, and does not repeat this row.
 */
export type SpecialtyItem = { key: string; nameAr: string; count: number };

export default function SpecialtyIndex({ items, active, activeNameAr }: {
  items: SpecialtyItem[];
  active: string;
  activeNameAr: string;
}) {
  if (!items.length) return null;
  return <nav className="specialty-index" aria-label="التخصصات" data-specialty-index>
    <div className="dir-filter-group">
      <h3 className="dir-filter-label">التخصص</h3>
      <ChipRow label="التخصص" limit={10}>
        <a className="dir-filter-tab" href="/directory" aria-current={active ? undefined : 'page'} data-specialty-link="all">
          كل التخصصات
        </a>
        {items.map((item) => <a key={item.key} className="dir-filter-tab"
          href={`/directory?group=${encodeURIComponent(item.key)}`}
          aria-current={active === item.key ? 'page' : undefined}
          data-specialty-link={item.key}>
          {item.nameAr}<span className="n">{item.count}</span>
        </a>)}
      </ChipRow>
      {active && activeNameAr && <p className="note" data-specialty-active>بتشوف تخصص «{activeNameAr}» بس. <a href="/directory">شوف كل التخصصات</a></p>}
    </div>
  </nav>;
}
