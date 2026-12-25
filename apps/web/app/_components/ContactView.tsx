import InboundForm from './InboundForm';
import SiteFooter from './SiteFooter';
import SiteHeader from './SiteHeader';
import { channelHref, lineHref, type ChannelType, type SiteContact } from '../_lib/site-contact';
import { textReader } from '../_lib/texts';

type Route = { title: string; text?: string; href?: string; link: string; ltr?: boolean };

/**
 * «التواصل» as the visitor sees it: every sentence comes from «النصوص», and the ways to reach him still come from the
 * panel's contact settings. Keeping the drawing here is what lets a test render it without a server and what makes the
 * words he changes land on the page.
 *
 * The first two cards are pages on this site and are always here; the rest come from the panel as one ordered list of
 * channels, so a phone, a WhatsApp number, a Telegram account or a link he adds appears as soon as he saves it, and a
 * channel he switches off stops showing. A form that is the only door is not support.
 */
export default function ContactView({ texts, contact }: { texts: Record<string, string>; contact: SiteContact }) {
  const t = textReader(texts);

  const CHANNEL_TEXT: Record<ChannelType, string> = {
    whatsapp: t('contact.channel.whatsapp'),
    telegram: t('contact.channel.telegram'),
    phone: t('contact.channel.phone'),
    email: t('contact.channel.email'),
    link: t('contact.channel.link'),
  };

  const channels = contact.channels.filter((channel) => channel.enabled && channelHref(channel).href);
  const direct: Route[] = [
    {
      title: t('contact.route.manage.title'),
      text: t('contact.route.manage.text'),
      href: '/manage-booking',
      link: t('contact.route.manage.link'),
    },
    {
      title: t('contact.route.staff.title'),
      text: t('contact.route.staff.text'),
      href: '/staff',
      link: t('contact.route.staff.link'),
    },
    ...channels.map((channel) => {
      const { href, ltr } = channelHref(channel);
      return {
        title: channel.label,
        text: CHANNEL_TEXT[channel.type],
        href,
        link:
          channel.type === 'whatsapp'
            ? t('contact.channel.whatsapp.cta')
            : channel.type === 'phone' || channel.type === 'email'
              ? channel.value
              : channel.label,
        ltr,
      };
    }),
    // The lines he wrote before there was a list of channels: kept, and shown as they were, so nothing he wrote is
    // lost by the new editor. A line that is a link still opens.
    ...contact.extraLines.map((line) => ({
      title: line.label,
      href: lineHref(line.value),
      link: line.value,
      ltr: !lineHref(line.value) || lineHref(line.value)!.startsWith('mailto:'),
    })),
  ];

  return (
    <main className="shell manage-page form-page">
      <SiteHeader />

      <section className="results-head page-head">
        <p className="eyebrow">{t('contact.kicker')}</p>
        <h1 className="page-title">{t('contact.title')}</h1>
        <p>{t('contact.intro')}</p>
      </section>

      <InboundForm
        kind="contact"
        submitLabel={t('contact.form.submit')}
        successTitle={t('contact.form.successTitle')}
        successLines={[t('contact.form.success1'), t('contact.form.success2'), t('contact.form.success3')]}
      />

      <section className="landing" aria-labelledby="direct-title">
        <div className="section-heading">
          <h2 id="direct-title">{t('contact.direct.title')}</h2>
          <span>{t('contact.direct.sub')}</span>
        </div>
        <div className="cards">
          {direct.map((item) => (
            <article className="category" key={item.title}>
              <h3>{item.title}</h3>
              {item.text && <p>{item.text}</p>}
              <p>
                {item.href ? (
                  <a href={item.href} dir={item.ltr ? 'ltr' : undefined}>
                    {item.link}
                  </a>
                ) : (
                  <span dir={item.ltr ? 'ltr' : undefined}>{item.link}</span>
                )}
              </p>
            </article>
          ))}
        </div>
      </section>

      <SiteFooter contact={contact} />
    </main>
  );
}
