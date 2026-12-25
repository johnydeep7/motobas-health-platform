import SiteHeader from './SiteHeader';
import PageHead from './PageHead';
import { SUPPORT_EMAIL } from '../_lib/support';
import type { SiteTexts } from '../_lib/texts';
import { textReader } from '../_lib/texts';

/**
 * «التوثيق والتقييمات» as it is drawn, with its sentences handed in.
 *
 * One sentence carries the support address inside it, so the text keeps a `{email}` placeholder and this view draws the
 * address as a real mail link. That way he can rewrite the sentence around the address without losing the link, and the
 * address itself still comes from the one place the site keeps it.
 */
function withEmail(text: string, email: string) {
  const [before, ...rest] = text.split('{email}');
  const after = rest.join('{email}');
  return (
    <>
      {before}
      <a href={`mailto:${email}`} dir="ltr">
        {email}
      </a>
      {after}
    </>
  );
}

export default function TrustView({ texts }: { texts: SiteTexts }) {
  const t = textReader(texts);
  const sections = [
    { key: 'prices', title: t('trust.prices.title'), body: t('trust.prices.body') },
    { key: 'payment', title: t('trust.payment.title'), body: t('trust.payment.body') },
    { key: 'reviews', title: t('trust.reviews.title'), body: t('trust.reviews.body') },
  ];
  return (
    <main className="shell manage-page">
      <SiteHeader />
      <PageHead kicker={t('trust.kicker')} title={t('trust.title')} sub={t('trust.sub')} />
      <article className="policy">
        {sections.map((section) => (
          <div key={section.key}>
            <h2>{section.title}</h2>
            <p>{section.body}</p>
          </div>
        ))}
        <h2>{t('trust.report.title')}</h2>
        <p>{withEmail(t('trust.report.body'), SUPPORT_EMAIL)}</p>
      </article>
    </main>
  );
}
