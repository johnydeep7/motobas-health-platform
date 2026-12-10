import type { Metadata } from 'next';
import SiteFooter from '../_components/SiteFooter';
import { absoluteUrl } from '../_lib/site';
import { getSiteContact } from '../_lib/site-contact';
import { getSiteStats } from '../_lib/site-stats';

// The numbers on this page are counted from the live directory, so the page is rebuilt when they could have changed
// rather than on every visit: an hour is enough, and the free instance is not asked for a count per page view.
export const revalidate = 3600;

const TITLE = 'عن دليل مطوبس الطبي';
const DESCRIPTION = 'دليل مطوبس الطبي: عيادات ومعامل وصيدليات ومراكز أشعة في مدينة مطوبس وقرى المركز، بحث وحجز من غير حساب، ومنصة لأصحاب الأماكن.';

export function generateMetadata(): Metadata {
  return {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: absoluteUrl('/about') },
    robots: { index: true, follow: true },
    openGraph: { type: 'website', locale: 'ar_EG', siteName: 'دليل مطوبس الطبي', url: absoluteUrl('/about'), title: TITLE, description: DESCRIPTION },
  };
}

const steps = [
  { n: '١', title: 'ابحث', text: 'اكتب التخصص أو اسم الطبيب أو نوع التحليل، أو اتفرج على الدليل حسب القرية.' },
  { n: '٢', title: 'اختار الموعد', text: 'المواعيد المتاحة قدامك، ولو المكان بيأكد الطلبات بنفسه بتشوف حالة الطلب أول بأول.' },
  { n: '٣', title: 'احجز من غير حساب', text: 'بتاخد رقم حجز ورمز، وتقدر تتابع أو تلغي الحجز بيهم من غير ما تعمل حساب.' },
];

const audiences = [
  { title: 'للمريض', text: 'يدور على مكان قريب، يشوف مواعيده وتليفونه، ويحجز من غير حساب ومن غير رسوم.' },
  { title: 'لصاحب المكان', text: 'صفحة كاملة بخدماته وأسعاره ومواعيده، وحجوزات توصله على شاشة واحدة، وتقارير بأرقام.' },
  { title: 'للشريك', text: 'معمل، صيدلية، مركز أشعة أو شريك تسويقي: الشراكة مفتوحة لكل الأنواع، والطلب بيتبعت من صفحة واحدة.' },
];

const format = (value: number) => new Intl.NumberFormat('ar-EG').format(value);

export default async function AboutPage() {
  const [stats, contact] = await Promise.all([getSiteStats(), getSiteContact()]);
  const numbers = [
    stats ? { value: stats.places, label: 'مكان طبي في الدليل' } : null,
    stats && stats.clinics > 0 ? { value: stats.clinics, label: 'عيادة ومعمل بصفحة على المنصة' } : null,
    stats ? { value: stats.specialties, label: 'تخصص طبي' } : null,
    stats ? { value: stats.villages, label: 'قرية ومدينة فيها أماكن' } : null,
  ].filter((item): item is { value: number; label: string } => item !== null);

  return <main className="shell">
    <header className="topbar">
      <a href="/" className="brand">دليل مطوبس الطبي</a>
      <nav className="top-links"><a href="/contact">تواصل ودعم</a><a href="/partner">كن شريك نجاح</a><a href="/search">ابحث عن مكان</a></nav>
    </header>

    <section className="hero">
      <p className="eyebrow">عن المنصة</p>
      <h1>مطوبس كلها<br />في دليل واحد</h1>
      <p className="intro">دليل مطوبس الطبي بيجمع العيادات والمعامل والصيدليات ومراكز الأشعة في مدينة مطوبس وقرى مركز مطوبس في كفر الشيخ، وبيخليك تحجز ميعادك من غير حساب.</p>
      <p className="note">مجاني للمريض، ومن غير رسوم على الحجز.</p>
    </section>

    {numbers.length > 0 && <section className="trust-strip" aria-label="أرقام الدليل" style={{ gridTemplateColumns: `repeat(auto-fit,minmax(150px,1fr))` }}>
      {numbers.map((item) => <div key={item.label}><b>{format(item.value)}</b><span>{item.label}</span></div>)}
    </section>}

    <section className="landing" aria-labelledby="what-title">
      <div className="section-heading"><h2 id="what-title">إيه اللي بنعمله</h2></div>
      <div className="cards two">
        <article className="category">
          <h3>دليل محلي، مش دليل عام</h3>
          <p>الأماكن هنا كلها في مركز مطوبس وقراه، بأسمائها المحلية وعناوينها وتليفوناتها ومواعيد العمل. المكان اللي مش في المركز مش موجود عندنا، وده اللي بيخلي البحث مفيد.</p>
        </article>
        <article className="category">
          <h3>حجز بيوصله للمكان</h3>
          <p>الحجز بيتبعت للمكان نفسه، وهو اللي بيأكده أو بيقترح ميعاد تاني. المريض بيشوف حالة حجزه في أي وقت برقم الحجز والرمز، ومش محتاج حساب ولا تطبيق عشان يعمل كده.</p>
        </article>
      </div>
    </section>

    <section className="landing" aria-labelledby="who-title">
      <div className="section-heading"><h2 id="who-title">لمين</h2></div>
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
      <div className="section-heading"><h2 id="honest-title">اللي مش بنعمله</h2></div>
      <div className="cards two">
        <article className="category">
          <h3>مش بديل عن الدكتور</h3>
          <p>المنصة بتوصلك بالمكان وبس. التشخيص والعلاج مسؤولية الطبيب، وأي معلومة هنا للاسترشاد.</p>
        </article>
        <article className="category">
          <h3>مش بنبيع بيانات المرضى</h3>
          <p>البيانات اللي بتتاخد للحجز هي الاسم والموبايل، وبتروح للمكان اللي حجزت عنده. مفيش بيع ولا مشاركة مع جهة تالتة.</p>
        </article>
      </div>
    </section>

    <section className="landing app-cta" aria-labelledby="cta-title">
      <h2 id="cta-title">ابدأ من هنا</h2>
      <p>دور على المكان اللي محتاجه واحجز ميعادك، أو ابعت طلب شراكة لو عندك مكان أو خدمة تقدمها لأهل مطوبس.</p>
      <p style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <a className="cta" href="/search">ابحث عن مكان</a>
        <a className="cta cta-brand" href="/partner">كن شريك نجاح</a>
      </p>
    </section>

    <SiteFooter contact={contact} />
  </main>;
}
