import Link from 'next/link';
import type { SiteTexts } from '../_lib/texts';
import { textReader } from '../_lib/texts';

/**
 * What a visitor reads when a legal page is turned off in the panel: the page says it is being revised and offers the
 * way to ask, instead of a silent 404 that reads like the site is broken.
 */
export default function LegalHiddenNotice({ texts, textKey }: { texts: SiteTexts; textKey: string }) {
  const t = textReader(texts);
  return (
    <main className="wrap legal-page" dir="rtl">
      <section className="card legal-doc" aria-labelledby="legal-hidden-title">
        <h1 id="legal-hidden-title">{t('legal.hidden.title')}</h1>
        <p>{t(textKey)}</p>
        <p>
          <Link className="btn btn-secondary" href="/contact">
            {t('legal.hidden.contact')}
          </Link>
        </p>
      </section>
    </main>
  );
}
