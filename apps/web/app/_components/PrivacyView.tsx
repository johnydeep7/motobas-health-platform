import { LegalDoc, type LegalBlock } from './LegalDoc';
import SiteFooter from './SiteFooter';
import type { SiteContact } from '../_lib/site-contact';
import { textReader, type SiteTexts } from '../_lib/texts';

/**
 * «الخصوصية» as the visitor reads it. Every heading, paragraph and list line comes from «النصوص»; this file only says
 * which key sits where, so the owner can rewrite the policy from the panel and the shape of the document stays his.
 *
 * The version, the date it was updated and the day it takes effect stay in the page for now: making them a form he
 * fills is the legal-pages stage, and a version that is not tied to the text it belongs to would be worse than none.
 */
/** The date the policy text last changed. Update it with the text, never on its own. */
const UPDATED = '٢٥ ديسمبر ٢٠٢٦';
/** The document's version, raised with every change to the words. */
const VERSION = '٢٫٠';
/** The day this version starts applying: the day it is published. */
const EFFECTIVE = '٢٥ ديسمبر ٢٠٢٦';

const SHAPE: { heading: string; paragraphs: string[]; bullets: string[] }[] = [
  { heading: 'privacy.b1.heading', paragraphs: ['privacy.b1.p1'], bullets: [] },
  { heading: 'privacy.b2.heading', paragraphs: ['privacy.b2.p1'], bullets: [] },
  {
    heading: 'privacy.b3.heading',
    paragraphs: ['privacy.b3.p1'],
    bullets: ['privacy.b3.l1', 'privacy.b3.l2', 'privacy.b3.l3', 'privacy.b3.l4', 'privacy.b3.l5', 'privacy.b3.l6', 'privacy.b3.l7'],
  },
  { heading: 'privacy.b4.heading', paragraphs: ['privacy.b4.p1'], bullets: [] },
  { heading: 'privacy.b5.heading', paragraphs: [], bullets: ['privacy.b5.l1', 'privacy.b5.l2', 'privacy.b5.l3'] },
  { heading: 'privacy.b6.heading', paragraphs: ['privacy.b6.p1'], bullets: [] },
  {
    heading: 'privacy.b7.heading',
    paragraphs: [],
    bullets: ['privacy.b7.l1', 'privacy.b7.l2', 'privacy.b7.l3', 'privacy.b7.l4', 'privacy.b7.l5', 'privacy.b7.l6'],
  },
  { heading: 'privacy.b8.heading', paragraphs: [], bullets: ['privacy.b8.l1', 'privacy.b8.l2', 'privacy.b8.l3', 'privacy.b8.l4'] },
  { heading: 'privacy.b9.heading', paragraphs: ['privacy.b9.p1'], bullets: [] },
  { heading: 'privacy.b10.heading', paragraphs: ['privacy.b10.p1'], bullets: [] },
  { heading: 'privacy.b11.heading', paragraphs: ['privacy.b11.p1'], bullets: [] },
  {
    heading: 'privacy.b12.heading',
    paragraphs: ['privacy.b12.p1'],
    bullets: ['privacy.b12.l1', 'privacy.b12.l2', 'privacy.b12.l3', 'privacy.b12.l4'],
  },
  {
    heading: 'privacy.b13.heading',
    paragraphs: [],
    bullets: ['privacy.b13.l1', 'privacy.b13.l2', 'privacy.b13.l3', 'privacy.b13.l4', 'privacy.b13.l5'],
  },
  { heading: 'privacy.b14.heading', paragraphs: ['privacy.b14.p1'], bullets: ['privacy.b14.l1', 'privacy.b14.l2', 'privacy.b14.l3'] },
  {
    heading: 'privacy.b15.heading',
    paragraphs: [],
    bullets: ['privacy.b15.l1', 'privacy.b15.l2', 'privacy.b15.l3', 'privacy.b15.l4', 'privacy.b15.l5', 'privacy.b15.l6'],
  },
  { heading: 'privacy.b16.heading', paragraphs: ['privacy.b16.p1'], bullets: [] },
  { heading: 'privacy.b17.heading', paragraphs: ['privacy.b17.p1'], bullets: [] },
  { heading: 'privacy.b18.heading', paragraphs: ['privacy.b18.p1'], bullets: [] },
  { heading: 'privacy.b19.heading', paragraphs: ['privacy.b19.p1'], bullets: [] },
  { heading: 'privacy.b20.heading', paragraphs: ['privacy.b20.p1'], bullets: [] },
];

export default function PrivacyView({ texts, contact }: { texts: SiteTexts; contact: SiteContact }) {
  const t = textReader(texts);
  const blocks: LegalBlock[] = SHAPE.map((block) => ({
    heading: t(block.heading),
    paragraphs: block.paragraphs.map((key) => t(key)),
    bullets: block.bullets.map((key) => t(key)),
  }));

  return (
    <>
      <LegalDoc
        eyebrow={t('privacy.eyebrow')}
        title={t('privacy.title')}
        updated={UPDATED}
        version={VERSION}
        effective={EFFECTIVE}
        intro={t('privacy.intro')}
        notice={t('privacy.notice')}
        blocks={blocks}
        other={{ href: '/terms', label: t('privacy.other.label') }}
      />
      <SiteFooter contact={contact} />
    </>
  );
}
