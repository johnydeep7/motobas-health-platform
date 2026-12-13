import type { Metadata } from 'next';
import InboundForm from '../_components/InboundForm';
import SiteFooter from '../_components/SiteFooter';
import { absoluteUrl } from '../_lib/site';
import { getSiteContact, lineHref, telHref, whatsappHref } from '../_lib/site-contact';

const TITLE = 'تواصل ودعم';
const DESCRIPTION = 'أرسل رسالة إلى إدارة ميعاد: مشكلة في حجز، أو حساب عيادة، أو معلومة غير صحيحة عن مكان، أو دفع. نرد على الرقم الذي تكتبه.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: absoluteUrl('/contact') },
  robots: { index: true, follow: true },
  openGraph: { type: 'website', locale: 'ar_EG', siteName: 'ميعاد', url: absoluteUrl('/contact'), title: TITLE, description: DESCRIPTION },
};

type Route = { title: string; text?: string; href?: string; link: string; ltr?: boolean };

/**
 * The ways to reach him that are not the form. The first two are pages on this site and are always here; the rest come
 * from the panel, so a phone, a WhatsApp number or a line he writes himself appears as soon as he saves it, and a line
 * he clears stops showing. A form that is the only door is not support.
 */
export default async function ContactPage() {
  const contact = await getSiteContact();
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
    ...(contact.publicEmail ? [{
      title: 'البريد الإلكتروني',
      text: 'لأي شكوى أو موضوع لا يندرج تحت الخيارات أعلاه. اكتب فيه رقم المتابعة إذا كنت قد أرسلت رسالة من هنا من قبل.',
      href: `mailto:${contact.publicEmail}`,
      link: contact.publicEmail,
      ltr: true,
    }] : []),
    ...(contact.publicPhone ? [{
      title: 'التليفون',
      text: 'اتصل بنا في مواعيد العمل. وإذا لم يرد أحد، أرسل رسالة من النموذج وسنتصل بك على الرقم الذي تكتبه.',
      href: telHref(contact.publicPhone),
      link: contact.publicPhone,
      ltr: true,
    }] : []),
    ...(contact.publicWhatsapp ? [{
      title: 'واتساب',
      text: 'الرقم نفسه على واتساب. أرسل رسالتك ومعه رقم المتابعة إن وُجد.',
      href: whatsappHref(contact.publicWhatsapp),
      link: 'افتح واتساب',
    }] : []),
    ...contact.extraLines.map((line) => ({ title: line.label, href: lineHref(line.value), link: line.value, ltr: !lineHref(line.value) || lineHref(line.value)!.startsWith('mailto:') })),
  ];

  return <main className="shell manage-page">
    <header className="topbar">
      <a href="/" className="brand">ميعاد</a>
      <nav className="top-links"><a href="/about">عن مطوبس</a><a href="/partner">كن شريك نجاح</a><a href="/">الرئيسية</a></nav>
    </header>

    <section className="results-head">
      <p className="eyebrow">تواصل ودعم</p>
      <h1>أرسل لنا رسالة</h1>
      <p>اكتب ما حدث بالتفصيل، وإذا كان لديك رقم حجز فاكتبه في الرسالة. يصل الرد إلى رقم الموبايل الذي ستكتبه، وإذا رغبت في متابعة رسالتك فأرسل رقم المتابعة.</p>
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
      <div className="section-heading"><h2 id="direct-title">طرق أخرى للتواصل</h2><span>دون إرسال رسالة</span></div>
      <div className="cards">
        {direct.map((item) => <article className="category" key={item.title}>
          <h3>{item.title}</h3>
          {item.text && <p>{item.text}</p>}
          <p>{item.href ? <a href={item.href} dir={item.ltr ? 'ltr' : undefined}>{item.link}</a> : <span dir={item.ltr ? 'ltr' : undefined}>{item.link}</span>}</p>
        </article>)}
      </div>
    </section>

    <SiteFooter contact={contact} />
  </main>;
}
