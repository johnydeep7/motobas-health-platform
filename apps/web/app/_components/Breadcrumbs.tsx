import { Fragment } from 'react';

export type Crumb = { label: string; href?: string };

/**
 * Where the reader is, in words: «الرئيسية › التخصص › القرية».
 *
 * It replaces the lone «رجوع» at the top of a page with the path that led here, so a visitor who arrived from a Google
 * result knows what this page is part of, and can step up one level instead of going back one screen. The last item is
 * the page itself and is not a link.
 */
export default function Breadcrumbs({ items, light = false }: { items: Crumb[]; light?: boolean }) {
  if (items.length === 0) return null;
  return (
    <nav className={light ? 'breadcrumb breadcrumb--light' : 'breadcrumb'} aria-label="مسار التصفح">
      {items.map((crumb, index) => (
        <Fragment key={`${crumb.label}-${index}`}>
          {index > 0 ? (
            <span className="breadcrumb__sep" aria-hidden="true">
              ›
            </span>
          ) : null}
          {crumb.href ? (
            <a href={crumb.href}>{crumb.label}</a>
          ) : (
            <span aria-current="page">{crumb.label}</span>
          )}
        </Fragment>
      ))}
    </nav>
  );
}
