import type { ReactNode } from 'react';

/**
 * The head of a section, the same on every page: a small eyebrow line, the title, a sentence of description, then the
 * gap before the content.
 *
 * Every size, weight, colour and gap comes from tokens.css (`--fs-eyebrow`, `--ls-eyebrow`, `--fs-section-title`,
 * `--fs-section-sub`, `--section-head-gap`). The eyebrow is optional because not every section has a category to name
 * above its title, and the action is optional because not every section has somewhere to send the reader.
 */
export default function SectionHeader({
  eyebrow,
  title,
  sub,
  action,
  meta,
  titleId,
}: {
  eyebrow?: string;
  title: string;
  sub?: string;
  action?: { label: string; href: string };
  /** A figure that belongs beside the title rather than after it, such as «١٩ مكان». */
  meta?: ReactNode;
  titleId?: string;
}) {
  return (
    <div className="section-head">
      {eyebrow ? <p className="section-head__eyebrow">{eyebrow}</p> : null}
      <div className="section-head__row">
        <h2 className="section-head__title" id={titleId}>
          {title}
        </h2>
        {meta}
        {action ? (
          <a className="section-head__action" href={action.href}>
            {action.label}
          </a>
        ) : null}
      </div>
      {sub ? <p className="section-head__sub">{sub}</p> : null}
    </div>
  );
}
