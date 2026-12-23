/**
 * The one page head: the kicker, the page's own name, and the sentence under it.
 *
 * The site had four: the home hero, `.hero` on the about page, `.results-head` on the search and directory pages, and a
 * bare `<h1>` inside a panel everywhere else. The type now comes from tokens.css, so a heading is the same size whether
 * it opens a list of results, a form or a policy.
 *
 * It keeps `.results-head` on the section because the search and directory pages hang their own controls (the live
 * search box, the sort select, the chip rows) off that class; the look comes from `.page-head`.
 */
export default function PageHead({
  kicker,
  title,
  sub,
  lead = false,
  children,
}: {
  /** The small line above the heading, such as «مطوبس وقراها». */
  kicker?: string;
  title: React.ReactNode;
  /** The sentence under the heading: what this page is for. */
  sub?: React.ReactNode;
  /** Draw the heading at the display size, for a page that is an introduction rather than a list. */
  lead?: boolean;
  /** Anything that belongs to the head: a search box, a count line, chips. */
  children?: React.ReactNode;
}) {
  return (
    <section className={`results-head page-head${lead ? ' page-head-lead' : ''}`}>
      {kicker && <p className="eyebrow">{kicker}</p>}
      <h1 className="page-title">{title}</h1>
      {sub && <p className="page-head-sub">{sub}</p>}
      {children}
    </section>
  );
}
