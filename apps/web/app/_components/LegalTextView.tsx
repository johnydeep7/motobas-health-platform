import { LegalDoc, type LegalBlock } from './LegalDoc';
import SiteFooter from './SiteFooter';
import type { SiteContact } from '../_lib/site-contact';
import { textReader, type SiteTexts } from '../_lib/texts';

/**
 * One section of a policy, named by the keys of its heading, paragraphs and list lines.
 *
 * `closing` is for the sentence a section ends on after its list: §9 of «الخصوصية» states the rules as a list and then
 * says what happens to the answers, and a sentence that carries the reader out of the list reads as part of the section
 * rather than as another rule in it.
 */
export type LegalShapeBlock = { heading: string; paragraphs: string[]; bullets: string[]; closing?: string[] };

/**
 * The one way «الخصوصية» and «الشروط» are drawn: both are a LegalDoc whose every word comes from «النصوص», and both
 * take their version, date and link from the same few keys, named after the page. One copy of that wiring means the
 * two policies cannot drift apart and the owner changes them the same way.
 *
 * The version, the date it was updated and the day it takes effect are passed in by the page for now: making them a
 * form he fills is the legal-pages stage, and a version that is not tied to the text it belongs to would be worse
 * than none.
 */
export function LegalTextView({
  group,
  shape,
  updated,
  version,
  effective,
  other,
  texts,
  contact,
}: {
  /** The page's group in «النصوص»: every key below is read as `${group}.…`. */
  group: 'privacy' | 'terms';
  shape: LegalShapeBlock[];
  updated: string;
  version: string;
  effective: string;
  /** The sibling policy, linked at the end of the document. */
  other: { href: string; labelKey: string };
  texts: SiteTexts;
  contact: SiteContact;
}) {
  const t = textReader(texts);
  const fill = (sentence: string, vars: Record<string, string>) => sentence.replace(/\{(\w+)\}/g, (_, key: string) => vars[key] ?? '');
  const versionLine = fill(t(`${group}.legalLine`), {
    updated: t(`${group}.updated`),
    version: t(`${group}.version`),
    effective: t(`${group}.effective`),
  });
  const blocks: LegalBlock[] = shape.map((block) => ({
    heading: t(block.heading),
    paragraphs: block.paragraphs.map((key) => t(key)),
    bullets: block.bullets.map((key) => t(key)),
    closing: block.closing?.map((key) => t(key)),
  }));

  return (
    <>
      <LegalDoc
        eyebrow={t(`${group}.eyebrow`)}
        title={t(`${group}.title`)}
        updated={updated}
        version={version}
        effective={effective}
        intro={t(`${group}.intro`)}
        notice={t(`${group}.notice`)}
        versionLine={versionLine}
        blocks={blocks}
        other={{ href: other.href, label: t(other.labelKey) }}
      />
      <SiteFooter contact={contact} />
    </>
  );
}
