import InboundForm from './InboundForm';
import SiteFooter from './SiteFooter';
import SiteHeader from './SiteHeader';
import { PARTNER_TYPES } from '../_lib/inbound';
import type { SiteContact } from '../_lib/site-contact';
import type { SiteTexts } from '../_lib/texts';
import { textReader } from '../_lib/texts';

/**
 * «كن شريك نجاح» as it is drawn, with its sentences handed in.
 *
 * The form keeps its own words where they belong to the form (its fields and its labels), and takes the four sentences
 * the page owns: the button, the title of the answer and the three lines under it.
 */
export default function PartnerView({ texts, contact }: { texts: SiteTexts; contact: SiteContact }) {
  const t = textReader(texts);
  const offers = [1, 2, 3].map((n) => ({
    key: n,
    title: t(`partner.offer.${n}.title`),
    text: t(`partner.offer.${n}.body`),
  }));
  return (
    <main className="shell manage-page form-page">
      <SiteHeader />

      <section className="results-head page-head">
        <p className="eyebrow">{t('partner.kicker')}</p>
        <h1 className="page-title">{t('partner.title')}</h1>
        <p>{t('partner.sub')}</p>
      </section>

      <section className="landing" aria-labelledby="offer-title">
        <div className="section-heading">
          <h2 id="offer-title">{t('partner.offer.title')}</h2>
        </div>
        <div className="cards">
          {offers.map((item) => (
            <article className="category" key={item.key}>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </article>
          ))}
        </div>
      </section>

      {/* «واتساب»: what a clinic actually gets, in its own words, before it fills the form. Every line is a site text
          the owner can change from the panel, so the promise and the product cannot drift apart. */}
      <section className="landing" aria-labelledby="whatsapp-title">
        <div className="section-heading">
          <h2 id="whatsapp-title">{t('partner.whatsapp.title')}</h2>
        </div>
        <p>{t('partner.whatsapp.body')}</p>
        <ul>
          <li>{t('partner.whatsapp.line1')}</li>
          <li>{t('partner.whatsapp.line2')}</li>
          <li>{t('partner.whatsapp.line3')}</li>
        </ul>
      </section>

      <InboundForm
        kind="partner"
        submitLabel={t('partner.form.submit')}
        successTitle={t('partner.form.successTitle')}
        successLines={[t('partner.form.success1'), t('partner.form.success2'), t('partner.form.success3')]}
      />

      <section className="landing" aria-labelledby="types-title">
        <div className="section-heading">
          <h2 id="types-title">{t('partner.types.title')}</h2>
        </div>
        <div className="chips" aria-label={t('partner.types.aria')}>
          {PARTNER_TYPES.map((type) => (
            <span className="chip" key={type.value}>
              {type.label}
            </span>
          ))}
        </div>
        <p className="hint">{t('partner.types.hint')}</p>
        <p>
          <a className="cta cta-brand" href="/register-clinic">
            {t('partner.types.cta')}
          </a>
        </p>
      </section>

      <SiteFooter contact={contact} />
    </main>
  );
}
