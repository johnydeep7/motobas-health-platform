import PageHead from './PageHead';
import SiteFooter from './SiteFooter';
import type { SiteContact } from '../_lib/site-contact';
import type { SiteTexts } from '../_lib/texts';
import { textReader } from '../_lib/texts';

/**
 * «عن ميعاد» as it is drawn, with its sentences handed in.
 *
 * The page itself only reads: the numbers from the live directory, the contact details for the footer, and the sentences
 * from «النصوص». Keeping the drawing here means the words can be tested without a server, and it is what makes «he
 * changed a line and the page says it» something a test can prove instead of something a screenshot has to show.
 */
export type AboutStats = { places: number; clinics: number; specialties: number; villages: number } | null;

const format = (value: number) => new Intl.NumberFormat('ar-EG').format(value);

/** One titled card: the shape both card rows on this page use, so the two rows cannot drift apart. */
function CardRow({ items }: { items: Array<{ key: string; title: string; text: string }> }) {
  return (
    <div className={`cards${items.length === 2 ? ' two' : ''}`}>
      {items.map((item) => (
        <article className="category" key={item.key}>
          <h3>{item.title}</h3>
          <p>{item.text}</p>
        </article>
      ))}
    </div>
  );
}

export default function AboutView({ texts, stats, contact }: { texts: SiteTexts; stats: AboutStats; contact: SiteContact }) {
  const t = textReader(texts);
  const numbers = [
    stats ? { key: 'places', value: stats.places, label: t('about.stats.places') } : null,
    stats && stats.clinics > 0 ? { key: 'clinics', value: stats.clinics, label: t('about.stats.clinics') } : null,
    stats ? { key: 'specialties', value: stats.specialties, label: t('about.stats.specialties') } : null,
    stats ? { key: 'villages', value: stats.villages, label: t('about.stats.villages') } : null,
  ].filter((item): item is { key: string; value: number; label: string } => item !== null);

  return (
    <main className="shell">
      {/* The page opens the way every other page on the site opens: the kicker, the page's name at the display size, and
        the line under it. It used to open on a teal panel of its own, which nothing else on the site had. */}
      <PageHead lead kicker={t('about.kicker')} title={t('about.title')} sub={t('about.sub')}>
        <p className="note">{t('about.note')}</p>
      </PageHead>

      {/* The same number tiles the home page uses, counted from the live directory. */}
      {numbers.length > 0 && (
        <ul className="stat-strip about-stats" aria-label={t('about.stats.aria')}>
          {numbers.map((item) => (
            <li className="stat-tile" key={item.key}>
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
        <CardRow
          items={[
            { key: 'local', title: t('about.what.local.title'), text: t('about.what.local.body') },
            { key: 'booking', title: t('about.what.booking.title'), text: t('about.what.booking.body') },
          ]}
        />
      </section>

      <section className="landing" aria-labelledby="who-title">
        <div className="section-heading">
          <h2 id="who-title">{t('about.who.title')}</h2>
        </div>
        <CardRow
          items={[
            { key: 'patient', title: t('about.who.patient.title'), text: t('about.who.patient.body') },
            { key: 'owner', title: t('about.who.owner.title'), text: t('about.who.owner.body') },
            { key: 'partner', title: t('about.who.partner.title'), text: t('about.who.partner.body') },
          ]}
        />
      </section>

      <section className="landing" aria-labelledby="steps-title">
        <div className="section-heading">
          <h2 id="steps-title">{t('about.steps.title')}</h2>
        </div>
        <div className="cards">
          {[1, 2, 3].map((n) => (
            <article className="category" key={n}>
              <span className="step-n">{['١', '٢', '٣'][n - 1]}</span>
              <h3>{t(`about.steps.${n}.title`)}</h3>
              <p>{t(`about.steps.${n}.body`)}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="landing" aria-labelledby="honest-title">
        <div className="section-heading">
          <h2 id="honest-title">{t('about.honest.title')}</h2>
        </div>
        <CardRow
          items={[
            { key: 'doctor', title: t('about.honest.doctor.title'), text: t('about.honest.doctor.body') },
            { key: 'data', title: t('about.honest.data.title'), text: t('about.honest.data.body') },
          ]}
        />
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
