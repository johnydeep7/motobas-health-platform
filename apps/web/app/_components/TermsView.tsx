import { LegalDoc, type LegalBlock } from './LegalDoc';
import SiteFooter from './SiteFooter';
import type { SiteContact } from '../_lib/site-contact';
import { textReader, type SiteTexts } from '../_lib/texts';

/**
 * «الشروط» as the visitor reads them. Every heading, paragraph and list line comes from «النصوص»; this file only says
 * which key sits where, so the owner can rewrite the terms from the panel and the shape of the document stays his.
 *
 * The version, the date it was updated and the day it takes effect stay in the page for now: making them a form he
 * fills is the legal-pages stage, and a version that is not tied to the text it belongs to would be worse than none.
 */
/** The date the terms text last changed. Update it with the text, never on its own. */
const UPDATED = '٢٥ ديسمبر ٢٠٢٦';
/** The document's version, raised with every change to the words. */
const VERSION = '٢٫٠';
/** The day this version starts applying: the day it is published. */
const EFFECTIVE = '٢٥ ديسمبر ٢٠٢٦';

const SHAPE: { heading: string; paragraphs: string[]; bullets: string[] }[] = [
  { heading: 'terms.b1.heading', paragraphs: ['terms.b1.p1', 'terms.b1.p2'], bullets: [] },
  { heading: 'terms.b2.heading', paragraphs: ['terms.b2.p1', 'terms.b2.p2'], bullets: [] },
  {
    heading: 'terms.b3.heading',
    paragraphs: [],
    bullets: ['terms.b3.l1', 'terms.b3.l2', 'terms.b3.l3', 'terms.b3.l4', 'terms.b3.l5', 'terms.b3.l6', 'terms.b3.l7'],
  },
  { heading: 'terms.b4.heading', paragraphs: ['terms.b4.p1', 'terms.b4.p2', 'terms.b4.p3'], bullets: [] },
  { heading: 'terms.b5.heading', paragraphs: ['terms.b5.p1', 'terms.b5.p2'], bullets: [] },
  { heading: 'terms.b6.heading', paragraphs: [], bullets: ['terms.b6.l1', 'terms.b6.l2', 'terms.b6.l3', 'terms.b6.l4'] },
  { heading: 'terms.b7.heading', paragraphs: ['terms.b7.p1', 'terms.b7.p2'], bullets: [] },
  { heading: 'terms.b8.heading', paragraphs: ['terms.b8.p1'], bullets: [] },
  { heading: 'terms.b9.heading', paragraphs: [], bullets: ['terms.b9.l1', 'terms.b9.l2', 'terms.b9.l3', 'terms.b9.l4', 'terms.b9.l5'] },
  { heading: 'terms.b10.heading', paragraphs: ['terms.b10.p1', 'terms.b10.p2'], bullets: [] },
  { heading: 'terms.b11.heading', paragraphs: ['terms.b11.p1'], bullets: [] },
  { heading: 'terms.b12.heading', paragraphs: ['terms.b12.p1'], bullets: [] },
  { heading: 'terms.b13.heading', paragraphs: ['terms.b13.p1'], bullets: [] },
];

export default function TermsView({ texts, contact }: { texts: SiteTexts; contact: SiteContact }) {
  const t = textReader(texts);
  const blocks: LegalBlock[] = SHAPE.map((block) => ({
    heading: t(block.heading),
    paragraphs: block.paragraphs.map((key) => t(key)),
    bullets: block.bullets.map((key) => t(key)),
  }));

  return (
    <>
      <LegalDoc
        eyebrow={t('terms.eyebrow')}
        title={t('terms.title')}
        updated={UPDATED}
        version={VERSION}
        effective={EFFECTIVE}
        intro={t('terms.intro')}
        notice={t('terms.notice')}
        blocks={blocks}
        other={{ href: '/privacy', label: t('terms.other.label') }}
      />
      <SiteFooter contact={contact} />
    </>
  );
}
