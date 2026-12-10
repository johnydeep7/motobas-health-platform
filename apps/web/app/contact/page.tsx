import type { Metadata } from 'next';
import InboundForm from '../_components/InboundForm';
import SiteFooter from '../_components/SiteFooter';
import { absoluteUrl } from '../_lib/site';
import { SUPPORT_EMAIL } from '../_lib/support';

const TITLE = 'تواصل ودعم';
const DESCRIPTION = 'ابعت رسالة لإدارة دليل مطوبس الطبي: مشكلة في حجز، حساب عيادة، معلومة غلط في الدليل، أو دفع. بنرد على الرقم اللي تكتبه.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: absoluteUrl('/contact') },
  robots: { index: true, follow: true },
  openGraph: { type: 'website', locale: 'ar_EG', siteName: 'دليل مطوبس الطبي', url: absoluteUrl('/contact'), title: TITLE, description: DESCRIPTION },
};

const direct = [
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
  {
    title: 'البريد الإلكتروني',
    text: 'لأي شكوى أو موضوع مش داخل في الخانات اللي فوق. اكتب فيه رقم المتابعة لو الرسالة بعتها من هنا قبل كده.',
    href: `mailto:${SUPPORT_EMAIL}`,
    link: SUPPORT_EMAIL,
  },
];

export default function ContactPage() {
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
          <p>{item.text}</p>
          <p><a href={item.href} dir={item.href.startsWith('mailto:') ? 'ltr' : undefined}>{item.link}</a></p>
        </article>)}
      </div>
    </section>

    <SiteFooter />
  </main>;
}
