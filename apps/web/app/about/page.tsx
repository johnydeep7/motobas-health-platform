import type { Metadata } from 'next';
import SiteFooter from '../_components/SiteFooter';
import { absoluteUrl } from '../_lib/site';
import { getSiteContact } from '../_lib/site-contact';
import { getSiteStats } from '../_lib/site-stats';

// The numbers on this page are counted from the live directory, so the page is rebuilt when they could have changed
// rather than on every visit: an hour is enough, and the free instance is not asked for a count per page view.
export const revalidate = 3600;

const TITLE = 'عن ميعاد';
const DESCRIPTION = 'ميعاد: عيادات ومعامل وصيدليات ومراكز أشعة في مدينة مطوبس وقرى المركز، بحث وحجز من غير حساب، ومنصة لأصحاب الأماكن.';

export function generateMetadata(): Metadata {
  return {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: absoluteUrl('/about') },
    robots: { index: true, follow: true },
    openGraph: { type: 'website', locale: 'ar_EG', siteName: 'ميعاد', url: absoluteUrl('/about'), title: TITLE, description: DESCRIPTION },
  };
}

const steps = [
  { n: '١', title: 'ابحث', text: 'اكتب التخصص أو اسم الطبيب أو نوع التحليل، أو استعرض الأماكن حسب القرية.' },
  { n: '٢', title: 'اختر الميعاد', text: 'المواعيد المتاحة أمامك، وإذا كان المكان يؤكد الطلبات بنفسه فسترى حالة الطلب أولًا بأول.' },
  { n: '٣', title: 'احجز دون حساب', text: 'تحصل على رقم حجز ورمز، وبهما يمكنك متابعة الحجز أو إلغاؤه دون إنشاء حساب.' },
];

const audiences = [
  { title: 'للمريض', text: 'يبحث عن مكان قريب، ويطّلع على مواعيده وتليفونه، ويحجز دون حساب ودون رسوم.' },
  { title: 'لصاحب المكان', text: 'صفحة كاملة بخدماته وأسعاره ومواعيده، وحجوزات تصل إليه في شاشة واحدة، وتقارير بالأرقام.' },
  { title: 'للشريك', text: 'معمل أو صيدلية أو مركز أشعة أو شريك تسويقي: الشراكة متاحة لكل الأنواع، ويُرسل الطلب من صفحة واحدة.' },
];

const format = (value: number) => new Intl.NumberFormat('ar-EG').format(value);

export default async function AboutPage() {
  const [stats, contact] = await Promise.all([getSiteStats(), getSiteContact()]);
  const numbers = [
    stats ? { value: stats.places, label: 'مكان طبي في ميعادك' } : null,
    stats && stats.clinics > 0 ? { value: stats.clinics, label: 'عيادة ومعمل بصفحة على المنصة' } : null,
    stats ? { value: stats.specialties, label: 'تخصص طبي' } : null,
    stats ? { value: stats.villages, label: 'قرية ومدينة فيها أماكن' } : null,
  ].filter((item): item is { value: number; label: string } => item !== null);

  return <main className="shell">
    <header className="topbar">
      <a href="/" className="brand">ميعاد</a>
      <nav className="top-links"><a href="/contact">تواصل ودعم</a><a href="/partner">كن شريك نجاح</a><a href="/search">ابحث عن مكان</a></nav>
    </header>

    <section className="hero">
      <p className="eyebrow">عن ميعاد</p>
      <h1>مطوبس كلها<br />في مكان واحد</h1>
      <p className="intro">يجمع ميعاد العيادات والمعامل والصيدليات ومراكز الأشعة في مدينة مطوبس وقرى مركز مطوبس في كفر الشيخ، ويتيح لك حجز ميعادك دون حساب.</p>
      <p className="note">مجاني للمريض، ودون رسوم على الحجز.</p>
    </section>

    {numbers.length > 0 && <section className="trust-strip" aria-label="أرقام ميعادك" style={{ gridTemplateColumns: `repeat(auto-fit,minmax(150px,1fr))` }}>
      {numbers.map((item) => <div key={item.label}><b>{format(item.value)}</b><span>{item.label}</span></div>)}
    </section>}

    <section className="landing" aria-labelledby="what-title">
      <div className="section-heading"><h2 id="what-title">ما نقدمه</h2></div>
      <div className="cards two">
        <article className="category">
          <h3>محلي، لا شامل</h3>
          <p>الأماكن هنا كلها داخل مركز مطوبس وقراه، بأسمائها المحلية وعناوينها وتليفوناتها ومواعيد العمل. المكان الذي يقع خارج المركز غير مدرج، وهذا ما يجعل البحث مفيدًا.</p>
        </article>
        <article className="category">
          <h3>حجز يصل إلى المكان</h3>
          <p>يُرسل الحجز إلى المكان نفسه، وهو من يؤكده أو يقترح ميعادًا آخر. ويرى المريض حالة حجزه في أي وقت برقم الحجز والرمز، دون حاجة إلى حساب أو تطبيق.</p>
        </article>
      </div>
    </section>

    <section className="landing" aria-labelledby="who-title">
      <div className="section-heading"><h2 id="who-title">لمن</h2></div>
      <div className="cards">
        {audiences.map((item) => <article className="category" key={item.title}><h3>{item.title}</h3><p>{item.text}</p></article>)}
      </div>
    </section>

    <section className="landing" aria-labelledby="steps-title">
      <div className="section-heading"><h2 id="steps-title">الحجز في ٣ خطوات</h2></div>
      <div className="cards">
        {steps.map((step) => <article className="category" key={step.n}><span className="step-n">{step.n}</span><h3>{step.title}</h3><p>{step.text}</p></article>)}
      </div>
    </section>

    <section className="landing" aria-labelledby="honest-title">
      <div className="section-heading"><h2 id="honest-title">ما لا نفعله</h2></div>
      <div className="cards two">
        <article className="category">
          <h3>ليس بديلًا عن الطبيب</h3>
          <p>المنصة توصلك بالمكان فقط. التشخيص والعلاج مسؤولية الطبيب، وأي معلومة هنا للاسترشاد.</p>
        </article>
        <article className="category">
          <h3>لا نبيع بيانات المرضى</h3>
          <p>البيانات التي تُطلب للحجز هي الاسم والموبايل، وتُرسل إلى المكان الذي حجزت عنده. لا بيع ولا مشاركة مع أي طرف ثالث.</p>
        </article>
      </div>
    </section>

    <section className="landing app-cta" aria-labelledby="cta-title">
      <h2 id="cta-title">ابدأ من هنا</h2>
      <p>ابحث عن المكان الذي تحتاجه واحجز ميعادك، أو أرسل طلب شراكة إذا كان لديك مكان أو خدمة تقدمها لأهل مطوبس.</p>
      <p style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <a className="cta" href="/search">ابحث عن مكان</a>
        <a className="cta cta-brand" href="/partner">كن شريك نجاح</a>
      </p>
    </section>

    <SiteFooter contact={contact} />
  </main>;
}
