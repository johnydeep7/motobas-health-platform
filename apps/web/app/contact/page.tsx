import type { Metadata } from 'next';
import InboundForm from '../_components/InboundForm';
import SiteFooter from '../_components/SiteFooter';
import { absoluteUrl } from '../_lib/site';
import { shareCard } from '../_lib/seo';
import { channelHref, lineHref, getSiteContact, type ChannelType } from '../_lib/site-contact';
import SiteHeader from '../_components/SiteHeader';

const TITLE = 'تواصل ودعم';
const DESCRIPTION =
  'أرسل رسالة إلى إدارة ميعاد: مشكلة في حجز، أو حساب عيادة، أو معلومة غير صحيحة عن مكان، أو دفع. نرد على الرقم الذي تكتبه.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: absoluteUrl('/contact') },
  robots: { index: true, follow: true },
  ...shareCard({ title: TITLE, description: DESCRIPTION, url: absoluteUrl('/contact') }),
};

type Route = { title: string; text?: string; href?: string; link: string; ltr?: boolean };

/**
 * The ways to reach him that are not the form. The first two are pages on this site and are always here; the rest come
 * from the panel as one ordered list of channels, so a phone, a WhatsApp number, a Telegram account or a link he adds
 * appears as soon as he saves it, and a channel he switches off stops showing. A form that is the only door is not
 * support.
 */
const CHANNEL_TEXT: Record<ChannelType, string> = {
  whatsapp: 'الرقم نفسه على واتساب. أرسل رسالتك ومعه رقم المتابعة إن وُجد.',
  telegram: 'راسلنا على تليجرام، واكتب رقم المتابعة إن كان لديك واحد.',
  phone: 'اتصل بنا في مواعيد العمل. وإذا لم يرد أحد، أرسل رسالة من النموذج وسنتصل بك على الرقم الذي تكتبه.',
  email: 'لأي شكوى أو موضوع لا يندرج تحت الخيارات أعلاه. اكتب فيه رقم المتابعة إذا كنت قد أرسلت رسالة من هنا من قبل.',
  link: 'صفحة أو حساب رسمي تابع لميعاد.',
};
export default async function ContactPage() {
  const contact = await getSiteContact();
  const channels = contact.channels.filter((channel) => channel.enabled && channelHref(channel).href);
  const direct: Route[] = [
    {
      title: 'إدارة الحجز',
      text: 'إذا كان معك رقم الحجز ورمزه، يمكنك متابعة الحجز أو إلغاؤه بنفسك دون انتظار رد أحد.',
      href: '/manage-booking',
      link: 'افتح إدارة الحجز',
    },
    {
      title: 'دخول العيادات والمعامل',
      text: 'إذا كان لديك حساب مكان على ميعاد وكلمة المرور لا تعمل، فمدير المكان هو من يعيد ضبطها من صفحة الفريق.',
      href: '/staff',
      link: 'دخول الموظفين',
    },
    ...channels.map((channel) => {
      const { href, ltr } = channelHref(channel);
      return {
        title: channel.label,
        text: CHANNEL_TEXT[channel.type],
        href,
        link:
          channel.type === 'whatsapp'
            ? 'افتح واتساب'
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
        <p className="eyebrow">تواصل ودعم</p>
        <h1 className="page-title">أرسل لنا رسالة</h1>
        <p>
          اكتب ما حدث بالتفصيل، وإذا كان لديك رقم حجز فاكتبه في الرسالة. يصل الرد إلى رقم الموبايل الذي ستكتبه، وإذا رغبت في متابعة رسالتك
          فأرسل رقم المتابعة.
        </p>
      </section>

      <InboundForm
        kind="contact"
        submitLabel="أرسل الرسالة"
        successTitle="وصلتنا رسالتك"
        successLines={[
          'سنراجع الرسالة ونرد عليك على رقم الموبايل الذي كتبته.',
          'إذا كانت المشكلة في حجز، فسيكون الرد أسرع إذا وضعت رقم الحجز في نص الرسالة.',
          'إذا رغبت في إرسال تفاصيل أكثر، أرسل رسالة أخرى واكتب فيها رقم المتابعة أعلاه.',
        ]}
      />

      <section className="landing" aria-labelledby="direct-title">
        <div className="section-heading">
          <h2 id="direct-title">طرق أخرى للتواصل</h2>
          <span>دون إرسال رسالة</span>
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
