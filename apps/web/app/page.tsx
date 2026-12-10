import type { Metadata } from 'next';
import HomeSearch from './_components/HomeSearch';
import { homeMetadata, jsonLdScript, siteJsonLd } from './_lib/seo';
import SiteFooter from './_components/SiteFooter';
import { getSiteContact } from './_lib/site-contact';
import { ANDROID_APK_URL } from './_lib/site';
import { listTodaySlots } from './_lib/today';

/** «3:30 م» in Cairo's own clock, for the times the clinics publish. */
const slotTime = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit' });
const icons: Record<string, React.ReactNode> = {
  doc: <span className="ico" aria-hidden="true" dangerouslySetInnerHTML={{ __html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3v6a4 4 0 0 0 8 0V3"/><path d="M10 13v2a4 4 0 0 0 8 0v-1"/><circle cx="18" cy="12" r="2"/></svg>' }} />,
  lab: <span className="ico" aria-hidden="true" dangerouslySetInnerHTML={{ __html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"/><path d="M8 15h8"/></svg>' }} />,
  xray: <span className="ico" aria-hidden="true" dangerouslySetInnerHTML={{ __html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M12 8v8M9 10h6M9 13h6"/></svg>' }} />,
};
const categories = [
  { icon: 'doc', q: 'طبيب', title: 'الأطباء والعيادات', description: 'ابحث حسب التخصص والطبيب ومكان العيادة.' },
  { icon: 'lab', q: 'تحاليل', title: 'معامل التحاليل', description: 'اعرف الخدمات المتاحة ومواعيد استقبال الطلبات.' },
  { icon: 'xray', q: 'أشعة', title: 'مراكز الأشعة', description: 'استعرض مراكز الأشعة والخدمات المقدمة.' },
];

const steps = [
  { n: '١', title: 'ابحث', text: 'اكتب التخصص أو اسم الطبيب أو نوع التحليل.' },
  { n: '٢', title: 'اختار الموعد', text: 'مواعيد مباشرة أو طلب حجز تؤكده المنشأة معاك.' },
  { n: '٣', title: 'احجز من غير حساب', text: 'هتاخد رقم الحجز ورمز لمتابعته أو إلغائه، وهنأكد معاك على الموبايل.' },
];
const audiences = [
  { title: 'للمرضى', text: 'ابحث واحجز وتابع حجزك من الموبايل أو من الموقع، وتقدر تلغيه برقم الحجز.' },
  { title: 'للعيادات والمعامل', text: 'استقبل الحجوزات، أكّدها أو غيّر مواعيدها، وكل ده من شاشة موظفين بسيطة.' },
];
const faqs = [
  { q: 'هل محتاج أعمل حساب؟', a: 'لا. البحث والحجز بدون حساب، وكل اللي محتاجه اسمك ورقم موبايلك. بعد الحجز بتاخد رقم حجز ورمز تتابع بيه.' },
  { q: 'الحجز بيتأكد فورًا؟', a: 'في المواعيد المباشرة آه. في طلبات الحجز المنشأة هي اللي بتأكد، وحالة الحجز بتظهر لك.' },
  { q: 'التطبيق متاح فين؟', a: 'تطبيق أندرويد متاح للتنزيل من الصفحة دي، وعلى آيفون تقدر تثبّت الموقع على الشاشة الرئيسية من سفاري. الاتنين بيشتغلوا على نفس الحجوزات.' },
  { q: 'بياناتي بتتحفظ إزاي؟', a: 'بنجمع الحد الأدنى اللازم للحجز (الاسم والموبايل)، ومش بنعرض بياناتك لأي حد غير المنشأة اللي حجزت عندها.' },
];

// Reads PUBLIC_DIRECTORY_ENABLED per request so the directory link follows the server's setting without a rebuild.
export const dynamic = 'force-dynamic';

const directoryOn = process.env.PUBLIC_DIRECTORY_ENABLED === 'true';

/** The home page carries the site's own name, description, canonical link and share card. */
export function generateMetadata(): Metadata { return homeMetadata(); }

export default async function HomePage() {
  const [contact, todaySlots] = await Promise.all([getSiteContact(), listTodaySlots(6)]);
  return (
    <main className="shell">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(siteJsonLd()) }} />
      <header className="topbar"><strong>دليل مطوبس الطبي</strong><nav className="top-links">{directoryOn && <a href="/directory">دليل الأماكن</a>}<a href="/manage-booking">إدارة الحجز</a><a href="/register-clinic">سجّل عيادتك</a><a href="/staff">دخول الموظفين</a><span>مطوبس · كفر الشيخ</span></nav></header>
      <section className="hero">
        <p className="eyebrow">دليل الخدمات الصحية المحلي</p>
        <h1>الخدمة الطبية المناسبة<br />أقرب وأسهل في الوصول</h1>
        <p className="intro">ابحث عن طبيب أو عيادة أو معمل تحاليل أو مركز أشعة في مدينة مطوبس والقرى التابعة لها.</p>
        <HomeSearch directoryEnabled={directoryOn} />
        <p className="note">لا يتطلب البحث إنشاء حساب.</p>
        <div className="quick" aria-label="بحث سريع">{['باطنة', 'أطفال', 'نساء وتوليد', 'أسنان', 'عيون', 'تحاليل', 'أشعة'].map((x) => <a key={x} href={`/search?q=${encodeURIComponent(x)}`}>{x}</a>)}</div>
      </section>
      {/* Real availability, not a promise: these times come from the clinics' own schedules and disappear as they fill. */}
      {todaySlots.length > 0 && <section className="landing today-strip" aria-labelledby="today-title">
        <div className="section-heading"><h2 id="today-title">أقرب ميعاد النهاردة</h2><span>مواعيد متاحة للحجز دلوقتي</span></div>
        <div className="cards today-cards">{todaySlots.map((s) => <a className="category today-card" key={s.slotId} href={`/book?service=${s.serviceId}&mode=DIRECT`}>
          <strong className="today-time">{slotTime.format(new Date(s.startsAt))}</strong>
          <h3>{s.serviceName}{s.doctor ? ` · د. ${s.doctor}` : ''}</h3>
          <p>{s.organizationName} · {s.branchName} · {s.villageNameAr}</p>
        </a>)}</div>
        <p className="note">المواعيد دي من جدول المكان نفسه، وبتتشال أول ما حد يحجزها. <a href="/directory?open=1">شوف الأماكن المفتوحة دلوقتي</a></p>
      </section>}
      <section className="trust-strip" aria-label="مميزات"><div><b>بدون حساب</b><span>ابحث واحجز برقم موبايلك بس</span></div><div><b>مجاني للمرضى</b><span>مفيش رسوم على الحجز</span></div><div><b>من مطوبس لأهل مطوبس</b><span>عيادات ومعامل المدينة والقرى</span></div></section>
      <section className="categories" aria-labelledby="categories-title">
        <div className="section-heading"><h2 id="categories-title">استكشف الخدمات</h2><span>دليل محلي موحد</span></div>
        <div className="cards">{categories.map((item) => <a className="category" href={`/search?q=${encodeURIComponent(item.q)}`} key={item.title}>{icons[item.icon]}<h3>{item.title}</h3><p>{item.description}</p><span className="arrow" aria-hidden="true">←</span></a>)}</div>
      </section>
      <section className="landing" aria-labelledby="how-title">
        <div className="section-heading"><h2 id="how-title">الحجز في ٣ خطوات</h2></div>
        <div className="cards">{steps.map((x) => <article className="category" key={x.n}><span className="step-n">{x.n}</span><h3>{x.title}</h3><p>{x.text}</p></article>)}</div>
      </section>
      <section className="landing" aria-labelledby="who-title">
        <div className="section-heading"><h2 id="who-title">لمين الدليل؟</h2></div>
        <div className="cards two">{audiences.map((x) => <article className="category" key={x.title}><h3>{x.title}</h3><p>{x.text}</p></article>)}</div>
      </section>
      <section className="landing app-cta" aria-labelledby="app-title">
        <h2 id="app-title">تطبيق دليل مطوبس الطبي</h2>
        <p>نفس الخدمة على موبايلك: بحث وحجز ومتابعة الحجوزات، وشاشة مخصصة للموظفين. تطبيق أندرويد متاح للتنزيل دلوقتي، والموقع نفسه بيتثبّت على شاشتك الرئيسية من المتصفح.</p>
        <a className="cta cta-brand" style={{ color: '#fff' }} href={ANDROID_APK_URL} rel="nofollow">نزّل تطبيق أندرويد</a>
        <a className="cta" href="/search">ابدأ بالبحث من الموقع</a>
        <p className="note">على آيفون: افتح الموقع من سفاري، وبعدين «مشاركة» ← «إضافة إلى الشاشة الرئيسية». التنزيل مباشر من غير متجر ومن غير رسوم.</p>
      </section>
      <section className="landing" aria-labelledby="faq-title">
        <div className="section-heading"><h2 id="faq-title">أسئلة شائعة</h2></div>
        <div className="faq">{faqs.map((f) => <details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>)}</div>
      </section>
      <SiteFooter contact={contact} />
    </main>
  );
}
