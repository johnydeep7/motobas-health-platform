import { lineHref, telHref, whatsappHref, type SiteContact } from '../_lib/site-contact';
import { ANDROID_APK_URL } from '../_lib/site';

/**
 * The one footer on the site. The three pages this release adds are linked from here, and so is everything a visitor
 * might need to reach: who runs the directory, how to reach a person, the policies, and the line that keeps the site
 * honest about the information it shows.
 *
 * The ways to reach him come from the panel, so a phone or a WhatsApp number he adds later appears here without a
 * deploy, and a line he clears disappears.
 */
/**
 * rankingNote is the owner's own line about paid positions, written in the panel: it is the promise the page makes
 * about why anything appears where it appears, so it sits with the other standing statements rather than in the body.
 */
export default function SiteFooter({ contact, rankingNote }: { contact: SiteContact; rankingNote?: string }) {
  const extra = contact.extraLines.filter((line) => line.label && line.value);
  return <footer>
    {/* Two short lines instead of one run-on line of eight links and an address: the site's own pages, then the
        policies and the ways to reach him. Each link is its own 44px target, which a line of text never was. */}
    <nav className="footer-links" aria-label="صفحات الموقع">
      <a href={ANDROID_APK_URL} rel="nofollow">تطبيق أندرويد</a>
      <a href="/about">عن مطوبس</a>
      <a href="/contact">تواصل ودعم</a>
      <a href="/partner">كن شريك نجاح</a>
      <a href="/staff">دخول الموظفين</a>
    </nav>
    <nav className="footer-links" aria-label="السياسات والتواصل">
      <a href="/privacy">الخصوصية وبياناتك</a>
      <a href="/terms">شروط الاستخدام</a>
      <a href="/trust">التوثيق والتقييمات</a>
      {contact.publicEmail && <a href={`mailto:${contact.publicEmail}`} dir="ltr">{contact.publicEmail}</a>}
      {contact.publicPhone && <a href={telHref(contact.publicPhone)} dir="ltr">{contact.publicPhone}</a>}
      {contact.publicWhatsapp && <a href={whatsappHref(contact.publicWhatsapp)}>واتساب</a>}
      {extra.map((line) => <a key={`${line.label}-${line.value}`} href={lineHref(line.value)} dir={lineHref(line.value)?.startsWith('mailto:') || !lineHref(line.value) ? 'ltr' : undefined}>{line.label}</a>)}
    </nav>
    {rankingNote && <p className="footer-line">{rankingNote}</p>}
    <p className="footer-line">في الحالات الطارئة اتصل بالرقم ١٢٣.</p>
    <p className="footer-note">المعلومات والمواعيد تخضع لتأكيد مقدم الخدمة. الحجز لا يُعد مؤكدًا إلا بعد ظهور حالة التأكيد.</p>
  </footer>;
}
