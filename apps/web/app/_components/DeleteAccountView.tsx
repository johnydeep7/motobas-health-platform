import type { ReactNode } from 'react';
import EraseForm from '../delete-account/EraseForm';
import SiteFooter from './SiteFooter';
import SiteHeader from './SiteHeader';
import { SUPPORT_EMAIL } from '../_lib/support';
import type { SiteContact } from '../_lib/site-contact';
import { textReader, type SiteTexts } from '../_lib/texts';

/**
 * «حذف بياناتك»: the deletion page Google Play asks for, reachable without the app, naming the product, with a real
 * way to ask for deletion on it. Every sentence comes from «النصوص»; this file only says where each one sits.
 *
 * Three routes exist and the page is honest about all of them (in the app, from here with the booking's own code, or by
 * email) and about what stays, because a page that promises a self-service delete the product cannot do is worse than
 * no page: the reviewer checks, and the promise is the thing that gets rejected.
 *
 * A sentence that carries a link keeps a placeholder — {email}, {privacy}, {booking} — so the owner can rewrite the
 * sentence around it without losing the link, and the address never has to be typed again.
 */
const MAILTO = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('طلب حذف بيانات - ميعاد')}&body=${encodeURIComponent('الاسم:\nرقم الموبايل اللي حجزت بيه:\nرقم الحجز (لو معاك):\n\nعايز أمسح بياناتي من ميعاد.')}`;

const LINKED: Record<string, { href: string; label: string; ltr?: boolean }> = {
  '{email}': { href: `mailto:${SUPPORT_EMAIL}`, label: SUPPORT_EMAIL, ltr: true },
  '{privacy}': { href: '/privacy', label: 'سياسة الخصوصية' },
  '{booking}': { href: '/manage-booking', label: 'إدارة الحجز' },
};

/** Splits a sentence on its placeholders and draws each one as the link it stands for. */
function withLinks(text: string, labels: Record<string, string> = {}): ReactNode[] {
  return text.split(/(\{[a-z]+\})/g).map((part, index) => {
    const link = LINKED[part];
    if (!link) return part;
    return (
      <a key={`${part}-${index}`} href={link.href} dir={link.ltr ? 'ltr' : undefined}>
        {labels[part] ?? link.label}
      </a>
    );
  });
}

export default function DeleteAccountView({ texts, contact }: { texts: SiteTexts; contact: SiteContact }) {
  const t = textReader(texts);
  const linkLabels = { '{privacy}': t('delete.s7.privacy'), '{booking}': t('delete.link.booking') };

  return (
    <main className="shell manage-page">
      <SiteHeader />
      <article className="policy legal">
        <p className="eyebrow">{t('delete.eyebrow')}</p>
        <h1 className="page-title">{t('delete.title')}</h1>
        <p className="legal-updated">{t('delete.updated')}</p>
        <p className="intro">{t('delete.intro')}</p>

        <section>
          <h2>{t('delete.s1.title')}</h2>
          <ul>
            <li>
              <strong>{t('delete.s1.li1.label')}</strong> {t('delete.s1.li1.text')}
            </li>
            <li>
              <strong>{t('delete.s1.li2.label')}</strong> {t('delete.s1.li2.text')}
            </li>
          </ul>
        </section>

        <section>
          <h2>{t('delete.s2.title')}</h2>
          <p>{t('delete.s2.p1')}</p>
          <EraseForm />
        </section>

        <section>
          <h2>{t('delete.s3.title')}</h2>
          <p>{withLinks(t('delete.s3.p1'))}</p>
          <p>
            <a className="cta cta-brand" href={MAILTO}>
              {t('delete.s3.cta')}
            </a>
          </p>
          <p className="note">{t('delete.s3.note')}</p>
        </section>

        <section>
          <h2>{t('delete.s4.title')}</h2>
          <ul>
            <li>{t('delete.s4.li1')}</li>
            <li>{t('delete.s4.li2')}</li>
            <li>{t('delete.s4.li3')}</li>
            <li>{t('delete.s4.li4')}</li>
          </ul>
        </section>

        <section>
          <h2>{t('delete.s5.title')}</h2>
          <ul>
            <li>{t('delete.s5.li1')}</li>
            <li>{t('delete.s5.li2')}</li>
            <li>{withLinks(t('delete.s5.li3'), linkLabels)}</li>
            <li>{withLinks(t('delete.s5.li4'), linkLabels)}</li>
          </ul>
        </section>

        <section>
          <h2>{t('delete.s6.title')}</h2>
          <p>{t('delete.s6.p1')}</p>
          <p>{t('delete.s6.p2')}</p>
        </section>

        <section>
          <h2>{t('delete.s7.title')}</h2>
          <p>{withLinks(t('delete.s7.p1'))}</p>
          <p>
            <a href="/privacy">{t('delete.s7.privacy')}</a> · <a href="/terms">{t('delete.s7.terms')}</a>
          </p>
        </section>
      </article>
      <SiteFooter contact={contact} />
    </main>
  );
}
