import type { ReactNode } from 'react';
import { SUPPORT_EMAIL } from '../_lib/support';
import SiteHeader from './SiteHeader';

/** One section of a policy page: a heading, then paragraphs and/or a list, and optionally a closing paragraph. */
export type LegalBlock = {
  heading: string;
  paragraphs?: ReactNode[];
  bullets?: ReactNode[];
  /** The paragraph that ends the section after its list, where the section has one. */
  closing?: ReactNode[];
};

/**
 * The page both policies share: same card, same heading rhythm, same contact block, and a link to its
 * partner page. One copy of the shell means the privacy policy and the terms cannot drift apart.
 */
export function LegalDoc({
  eyebrow,
  title,
  updated,
  version,
  effective,
  intro,
  blocks,
  other,
  notice,
  versionLine,
}: {
  eyebrow: string;
  title: string;
  /** The date the text last changed, in Arabic, e.g. "9 ديسمبر 2026". */
  updated: string;
  /** The document's own version number, in Arabic digits, e.g. "٢٫٠". */
  version?: string;
  /** The day this version starts applying, in Arabic, e.g. "٢٥ ديسمبر ٢٠٢٦". Omitted when the page predates versioning. */
  effective?: string;
  intro: ReactNode;
  blocks: LegalBlock[];
  /** The sibling policy, linked at the end so a reader can move between the two. */
  other: { href: string; label: string };
  /** The line under the date that says what changed in this revision, when the change clause calls for one. */
  notice?: ReactNode;
  /**
   * The version line as the owner wrote it. When it is given it replaces the built-in one, so the date, the version and
   * the day it takes effect are his words in «النصوص», not a sentence the code keeps for him.
   */
  versionLine?: ReactNode;
}) {
  return (
    <main className="shell manage-page">
      <SiteHeader />
      <article className="policy legal">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="page-title">{title}</h1>
        <p className="legal-updated">
          {versionLine ?? (
            <>
              آخر تحديث: {updated} · النسخة {version ?? '1.0'}
              {effective ? ` · تسري من ${effective}` : ''}
            </>
          )}
        </p>
        {notice && <p className="note">{notice}</p>}
        <p className="intro">{intro}</p>
        {blocks.map((block) => (
          <section key={block.heading}>
            <h2>{block.heading}</h2>
            {block.paragraphs?.map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
            {block.bullets && (
              <ul>
                {block.bullets.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            )}
            {block.closing?.map((paragraph, index) => (
              <p key={`closing-${index}`}>{paragraph}</p>
            ))}
          </section>
        ))}
        <section>
          <h2>التواصل معانا</h2>
          <p>
            لأي سؤال، أو طلب بخصوص بياناتك، أو شكوى، ابعت على{' '}
            <a href={`mailto:${SUPPORT_EMAIL}`} dir="ltr">
              {SUPPORT_EMAIL}
            </a>
            . بنرد على كل رسالة.
          </p>
          <p>
            عايز تمسح بياناتك؟ كل الطرق وشروطها مكتوبة في <a href="/delete-account">صفحة حذف البيانات</a>.
          </p>
          <p>
            <a href={other.href}>{other.label}</a>
          </p>
        </section>
      </article>
    </main>
  );
}
