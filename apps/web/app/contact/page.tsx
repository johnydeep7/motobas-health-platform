import type { Metadata } from 'next';
import InboundForm from '../_components/InboundForm';
import SiteFooter from '../_components/SiteFooter';
import { absoluteUrl } from '../_lib/site';
import { getSiteContact, lineHref, telHref, whatsappHref } from '../_lib/site-contact';

const TITLE = 'تواصل ودعم';
const DESCRIPTION = 'ابعت رسالة لإدارة دليل مطوبس الطبي: مشكلة في حجز، حساب عيادة، معلومة غلط في الدليل، أو دفع. بنرد على الرقم اللي تكتبه.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: absoluteUrl('/contact') },
  robots: { index: true, follow: true },
  openGraph: { type: 'website', locale: 'ar_EG', siteName: 'دليل مطوبس الطبي', url: absoluteUrl('/contact'), title: TITLE, description: DESCRIPTION },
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
      text: 'لو معاك رقم الحجز ورمزه، تقدر تتابع الحجز أو تلغيه بنفسك من غير ما تستنى حد يرد عليك.',
      href: '/manage-booking',
      link: 'افتح إدارة الحجز',
    },
    {
      title: 'دخول العيادات والمعامل',
      text: 'لو عندك حساب مكان على المنصة وكلمة المرور مش شغالة، مدير المنشأة هو اللي يعيد ضبطها لك من صفحة الفريق.',
      href: '/staff',
      link: 'دخول الموظفين',
    },
    ...(contact.publicEmail ? [{
      title: 'البريد الإلكتروني',
      text: 'لأي شكوى أو موضوع مش داخل في الخانات اللي فوق. اكتب فيه رقم المتابعة لو الرسالة بعتها من هنا قبل كده.',
      href: `mailto:${contact.publicEmail}`,
      link: contact.publicEmail,
      ltr: true,
    }] : []),
    ...(contact.publicPhone ? [{
      title: 'التليفون',
      text: 'اتصل بينا في مواعيد العمل. لو محدش رد، ابعت رسالة من الفورم وهنكلمك على الرقم اللي تكتبه.',
      href: telHref(contact.publicPhone),
      link: contact.publicPhone,
      ltr: true,
    }] : []),
    ...(contact.publicWhatsapp ? [{
      title: 'واتساب',
      text: 'نفس الرقم على واتساب. ابعت رسالتك ومعاها رقم المتابعة لو عندك.',
      href: whatsappHref(contact.publicWhatsapp),
      link: 'افتح واتساب',
    }] : []),
    ...contact.extraLines.map((line) => ({ title: line.label, href: lineHref(line.value), link: line.value, ltr: !lineHref(line.value) || lineHref(line.value)!.startsWith('mailto:') })),
  ];

  return <main className="shell manage-page">
    <header className="topbar">
      <a href="/" className="brand">دليل مطوبس الطبي</a>
      <nav className="top-links"><a href="/about">عن مطوبس</a><a href="/partner">كن شريك نجاح</a><a href="/">الرئيسية</a></nav>
    </header>

    <section className="results-head">
      <p className="eyebrow">تواصل ودعم</p>
      <h1>ابعتلنا رسالة</h1>
      <p>اكتب اللي حصل بالتفصيل، ولو عندك رقم حجز اكتبه في الرسالة. الرد بيوصلك على رقم الموبايل اللي هتكتبه، ولو حبيت تتابع رسالتك ابعت رقم المتابعة.</p>
    </section>

    <InboundForm
      kind="contact"
      submitLabel="ابعت الرسالة"
      successTitle="وصلتنا رسالتك"
      successLines={[
        'هنراجع الرسالة ونرد عليك على رقم الموبايل اللي كتبته.',
        'لو المشكلة في حجز معاك، الرد هيكون أسرع لو حطيت رقم الحجز في نص الرسالة.',
        'لو حبيت تبعت تفاصيل أكتر، ابعت رسالة تانية واكتب فيها رقم المتابعة اللي فوق.',
      ]}
    />

    <section className="landing" aria-labelledby="direct-title">
      <div className="section-heading"><h2 id="direct-title">طرق تانية للتواصل</h2><span>من غير ما تبعت رسالة</span></div>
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
