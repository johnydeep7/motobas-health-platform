const categories = [
  { title: 'الأطباء والعيادات', description: 'ابحث حسب التخصص والطبيب ومكان العيادة.' },
  { title: 'معامل التحاليل', description: 'اعرف الخدمات المتاحة ومواعيد استقبال الطلبات.' },
  { title: 'مراكز الأشعة', description: 'استعرض مراكز الأشعة والخدمات المقدمة.' },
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
  { q: 'هل محتاج أعمل حساب؟', a: 'لا. البحث والحجز بدون حساب، والحجز بيتأكد برمز على رقم موبايلك.' },
  { q: 'الحجز بيتأكد فورًا؟', a: 'في المواعيد المباشرة آه. في طلبات الحجز المنشأة هي اللي بتأكد، وحالة الحجز بتظهر لك.' },
  { q: 'التطبيق متاح فين؟', a: 'تطبيق الموبايل (أندرويد وآيفون) قيد الإطلاق. لحد ما ينزل، الموقع بيعمل نفس الوظايف.' },
  { q: 'بياناتي بتتحفظ إزاي؟', a: 'بنجمع الحد الأدنى اللازم للحجز (الاسم والموبايل)، ومش بنعرض بياناتك لأي حد غير المنشأة اللي حجزت عندها.' },
];

// Reads PUBLIC_DIRECTORY_ENABLED per request so the directory link follows the server's setting without a rebuild.
export const dynamic = 'force-dynamic';

const directoryOn = process.env.PUBLIC_DIRECTORY_ENABLED === 'true';

export default function HomePage() {
  return (
    <main className="shell">
      <header className="topbar"><strong>دليل مطوبس الطبي</strong><nav className="top-links">{directoryOn && <a href="/directory">دليل الأماكن</a>}<a href="/manage-booking">إدارة الحجز</a><a href="/register-clinic">سجّل عيادتك</a><a href="/staff">دخول الموظفين</a><span>مطوبس · كفر الشيخ</span></nav></header>
      <section className="hero">
        <p className="eyebrow">دليل الخدمات الصحية المحلي</p>
        <h1>الخدمة الطبية المناسبة<br />أقرب وأسهل في الوصول</h1>
        <p className="intro">ابحث عن طبيب أو عيادة أو معمل تحاليل أو مركز أشعة في مدينة مطوبس والقرى التابعة لها.</p>
        <form className="search" action="/search">
          <label className="sr-only" htmlFor="q">اسم الطبيب أو التخصص أو الخدمة</label>
          <input id="q" name="q" placeholder="اسم الطبيب أو التخصص أو الخدمة" />
          <button type="submit">بحث</button>
        </form>
        <p className="note">لا يتطلب البحث إنشاء حساب.</p>
      </section>
      <section className="categories" aria-labelledby="categories-title">
        <div className="section-heading"><h2 id="categories-title">استكشف الخدمات</h2><span>دليل محلي موحد</span></div>
        <div className="cards">{categories.map((item) => <article className="category" key={item.title}><h3>{item.title}</h3><p>{item.description}</p><span className="arrow" aria-hidden="true">←</span></article>)}</div>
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
        <p>نفس الخدمة على موبايلك: بحث وحجز ومتابعة الحجوزات، وشاشة مخصصة للموظفين. قريبًا على أندرويد وآيفون.</p>
        <a className="cta" href="/search">ابدأ بالبحث من الموقع</a>
      </section>
      <section className="landing" aria-labelledby="faq-title">
        <div className="section-heading"><h2 id="faq-title">أسئلة شائعة</h2></div>
        <div className="faq">{faqs.map((f) => <details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>)}</div>
      </section>
      <footer>المعلومات والمواعيد تخضع لتأكيد مقدم الخدمة. الحجز لا يُعد مؤكدًا إلا بعد ظهور حالة التأكيد.</footer>
    </main>
  );
}
