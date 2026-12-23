import type { Metadata } from 'next';
import SiteFooter from '../_components/SiteFooter';
import { absoluteUrl } from '../_lib/site';
import { shareCard } from '../_lib/seo';
import { getSiteContact } from '../_lib/site-contact';
import { getSiteStats } from '../_lib/site-stats';
import SiteHeader from '../_components/SiteHeader';
import PageHead from '../_components/PageHead';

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
    ...shareCard({ title: TITLE, description: DESCRIPTION, url: absoluteUrl('/about') }),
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

  return (
    <main className="shell">
      <SiteHeader />

      {/* The page opens the way every other page on the site opens: the kicker, the page's name at the display size, and
        the line under it. It used to open on a teal panel of its own, which nothing else on the site had. */}
      <PageHead
        lead
        kicker="عن ميعاد"
        title="مطوبس كلها في مكان واحد"
        sub="يجمع ميعاد العيادات والمعامل والصيدليات ومراكز الأشعة في مدينة مطوبس وقرى مركز مطوبس في كفر الشيخ، ويتيح لك حجز ميعادك دون حساب."
      >
        <p className="note">مجاني للمريض، ودون رسوم على الحجز.</p>
      </PageHead>

      {/* The same number tiles the home page uses, counted from the live directory. */}
      {numbers.length > 0 && (
        <ul className="stat-strip about-stats" aria-label="أرقام ميعادك">
          {numbers.map((item) => (
            <li className="stat-tile" key={item.label}>
              <strong>{format(item.value)}</strong>
              <span>{item.label}</span>
            </li>
          ))}
        </ul>
      )}

      <section className="landing" aria-labelledby="what-title">
        <div className="section-heading">
          <h2 id="what-title">ما نقدمه</h2>
        </div>
        <div className="cards two">
          <article className="category">
            <h3>محلي، لا شامل</h3>
            <p>
              الأماكن هنا كلها داخل مركز مطوبس وقراه، بأسمائها المحلية وعناوينها وتليفوناتها ومواعيد العمل. المكان الذي يقع خارج المركز غير
              مدرج، وهذا ما يجعل البحث مفيدًا.
            </p>
          </article>
          <article className="category">
            <h3>حجز يصل إلى المكان</h3>
            <p>
              يُرسل الحجز إلى المكان نفسه، وهو من يؤكده أو يقترح ميعادًا آخر. ويرى المريض حالة حجزه في أي وقت برقم الحجز والرمز، دون حاجة إلى
              حساب أو تطبيق.
            </p>
          </article>
        </div>
      </section>

      <section className="landing" aria-labelledby="who-title">
        <div className="section-heading">
          <h2 id="who-title">لمن</h2>
        </div>
        <div className="cards">
          {audiences.map((item) => (
            <article className="category" key={item.title}>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="landing" aria-labelledby="steps-title">
        <div className="section-heading">
          <h2 id="steps-title">الحجز في ٣ خطوات</h2>
        </div>
        <div className="cards">
          {steps.map((step) => (
            <article className="category" key={step.n}>
              <span className="step-n">{step.n}</span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="landing" aria-labelledby="honest-title">
        <div className="section-heading">
          <h2 id="honest-title">ما لا نفعله</h2>
        </div>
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
        <div className="place-actions">
          <a className="btn btn-brand" href="/search">
            ابحث عن مكان
          </a>
          <a className="btn btn-ghost" href="/partner">
            كن شريك نجاح
          </a>
        </div>
      </section>

      <SiteFooter contact={contact} />
    </main>
  );
}
