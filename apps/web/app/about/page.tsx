import type { Metadata } from 'next';
import SiteFooter from '../_components/SiteFooter';
import { absoluteUrl } from '../_lib/site';
import { shareCard } from '../_lib/seo';
import { getSiteContact } from '../_lib/site-contact';
import { getSiteStats } from '../_lib/site-stats';
import { getSiteTexts, textReader } from '../_lib/texts';
import SiteHeader from '../_components/SiteHeader';
import PageHead from '../_components/PageHead';

// The numbers on this page are counted from the live directory, so the page is rebuilt when they could have changed
// rather than on every visit: an hour is enough, and the free instance is not asked for a count per page view.
export const revalidate = 3600;

const format = (value: number) => new Intl.NumberFormat('ar-EG').format(value);

export async function generateMetadata(): Promise<Metadata> {
  const t = textReader(await getSiteTexts());
  const title = t('about.meta.title');
  const description = t('about.meta.description');
  return {
    title,
    description,
    alternates: { canonical: absoluteUrl('/about') },
    robots: { index: true, follow: true },
    ...shareCard({ title, description, url: absoluteUrl('/about') }),
  };
}

export default async function AboutPage() {
  const [stats, contact, texts] = await Promise.all([getSiteStats(), getSiteContact(), getSiteTexts()]);
  const t = textReader(texts);
  const numbers = [
    stats ? { value: stats.places, label: t('about.stats.places') } : null,
    stats && stats.clinics > 0 ? { value: stats.clinics, label: t('about.stats.clinics') } : null,
    stats ? { value: stats.specialties, label: t('about.stats.specialties') } : null,
    stats ? { value: stats.villages, label: t('about.stats.villages') } : null,
  ].filter((item): item is { value: number; label: string } => item !== null);

  const audiences = [
    { key: 'patient', title: t('about.who.patient.title'), text: t('about.who.patient.body') },
    { key: 'owner', title: t('about.who.owner.title'), text: t('about.who.owner.body') },
    { key: 'partner', title: t('about.who.partner.title'), text: t('about.who.partner.body') },
  ];
  const steps = [1, 2, 3].map((n) => ({
    n: ['١', '٢', '٣'][n - 1],
    title: t(`about.steps.${n}.title`),
    text: t(`about.steps.${n}.body`),
  }));

  return (
    <main className="shell">
      <SiteHeader />

      {/* The page opens the way every other page on the site opens: the kicker, the page's name at the display size, and
        the line under it. It used to open on a teal panel of its own, which nothing else on the site had. */}
      <PageHead lead kicker={t('about.kicker')} title={t('about.title')} sub={t('about.sub')}>
        <p className="note">{t('about.note')}</p>
      </PageHead>

      {/* The same number tiles the home page uses, counted from the live directory. */}
      {numbers.length > 0 && (
        <ul className="stat-strip about-stats" aria-label={t('about.stats.aria')}>
          {numbers.map((item) => (
            <li className="stat-tile" key={item.label}>
              <strong>{format(item.value)}</strong>
              <span>{item.label}</span>
            </li>
          ))}
        </ul>
      )}

      <section className="landing" aria-labelledby="what-title">
        <div className="section-heading">
          <h2 id="what-title">{t('about.what.title')}</h2>
        </div>
        <div className="cards two">
          <article className="category">
            <h3>{t('about.what.local.title')}</h3>
            <p>{t('about.what.local.body')}</p>
          </article>
          <article className="category">
            <h3>{t('about.what.booking.title')}</h3>
            <p>{t('about.what.booking.body')}</p>
          </article>
        </div>
      </section>

      <section className="landing" aria-labelledby="who-title">
        <div className="section-heading">
          <h2 id="who-title">{t('about.who.title')}</h2>
        </div>
        <div className="cards">
          {audiences.map((item) => (
            <article className="category" key={item.key}>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="landing" aria-labelledby="steps-title">
        <div className="section-heading">
          <h2 id="steps-title">{t('about.steps.title')}</h2>
        </div>
        <div className="cards">
          {steps.map((step) => (
            <article className="category" key={step.n}>
              <span className="step-n">{step.n}</span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="landing" aria-labelledby="honest-title">
        <div className="section-heading">
          <h2 id="honest-title">{t('about.honest.title')}</h2>
        </div>
        <div className="cards two">
          <article className="category">
            <h3>{t('about.honest.doctor.title')}</h3>
            <p>{t('about.honest.doctor.body')}</p>
          </article>
          <article className="category">
            <h3>{t('about.honest.data.title')}</h3>
            <p>{t('about.honest.data.body')}</p>
          </article>
        </div>
      </section>

      <section className="landing app-cta" aria-labelledby="cta-title">
        <h2 id="cta-title">{t('about.cta.title')}</h2>
        <p>{t('about.cta.body')}</p>
        <div className="place-actions">
          <a className="btn btn-brand" href="/search">
            {t('about.cta.search')}
          </a>
          <a className="btn btn-ghost" href="/partner">
            {t('about.cta.partner')}
          </a>
        </div>
      </section>

      <SiteFooter contact={contact} />
    </main>
  );
}
