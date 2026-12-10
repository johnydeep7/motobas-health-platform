import type { Metadata } from 'next';
import InboundForm from '../_components/InboundForm';
import SiteFooter from '../_components/SiteFooter';
import { PARTNER_TYPES } from '../_lib/inbound';
import { getSiteContact } from '../_lib/site-contact';
import { absoluteUrl } from '../_lib/site';

const TITLE = 'كن شريك نجاح';
const DESCRIPTION = 'عيادة، معمل، صيدلية، مركز أشعة أو شريك تسويقي: قدّم طلب شراكة مع دليل مطوبس الطبي، وهنكلمك على رقمك.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: absoluteUrl('/partner') },
  robots: { index: true, follow: true },
  openGraph: { type: 'website', locale: 'ar_EG', siteName: 'دليل مطوبس الطبي', url: absoluteUrl('/partner'), title: TITLE, description: DESCRIPTION },
};

const offers = [
  { title: 'صفحة للمكان', text: 'خدماتك وأسعارك ومواعيدك وصور المكان، والناس توصلها من البحث في جوجل ومن الدليل.' },
  { title: 'مواعيد وحجز', text: 'استقبل حجوزات من الموقع والتطبيق، وأكدها أو غيّرها من شاشة موظفين واحدة.' },
  { title: 'تقارير', text: 'حجوزاتك وزيارات صفحتك وأوقات الذروة، بأرقام تقدر تبني عليها قرار.' },
];

export default async function PartnerPage() {
  const contact = await getSiteContact();
  return <main className="shell manage-page">
    <header className="topbar">
      <a href="/" className="brand">دليل مطوبس الطبي</a>
      <nav className="top-links"><a href="/about">عن مطوبس</a><a href="/contact">تواصل ودعم</a><a href="/">الرئيسية</a></nav>
    </header>

    <section className="results-head">
      <p className="eyebrow">شراكة</p>
      <h1>كن شريك نجاح</h1>
      <p>المنصة بتوصل المريض بأقرب مكان طبي في مطوبس وقراها. لو عندك مكان أو خدمة تقدمها لأهل المركز، ابعتلنا وهنكلمك.</p>
    </section>

    <section className="landing" aria-labelledby="offer-title">
      <div className="section-heading"><h2 id="offer-title">الشريك بياخد إيه</h2></div>
      <div className="cards">
        {offers.map((item) => <article className="category" key={item.title}><h3>{item.title}</h3><p>{item.text}</p></article>)}
      </div>
    </section>

    <InboundForm
      kind="partner"
      submitLabel="ابعت طلب الشراكة"
      successTitle="وصلنا طلب الشراكة"
      successLines={[
        'هنراجع الطلب ونكلمك على رقم الموبايل اللي كتبته.',
        'لو المكان عيادة أو معمل، تقدر تسجله بنفسك من صفحة تسجيل العيادات وتستنى التفعيل بعد المراجعة.',
        'مش لازم تكون مكان طبي: الشريك التسويقي وأي نوع تاني بنقرأه بنفس الطريقة.',
      ]}
    />

    <section className="landing" aria-labelledby="types-title">
      <div className="section-heading"><h2 id="types-title">الأنواع اللي بنشتغل معاها</h2></div>
      <div className="chips" aria-label="أنواع الشركاء">
        {PARTNER_TYPES.map((type) => <span className="chip" key={type.value}>{type.label}</span>)}
      </div>
      <p className="hint">ولو نوعك مش في القائمة، اختار «غير ذلك» واكتب نوعك في الملاحظات. مش بنرفض حد عشان نوعه مش موجود في الاختيارات.</p>
      <p><a className="cta cta-brand" href="/register-clinic">عيادة أو معمل؟ سجّله بنفسك</a></p>
    </section>

    <SiteFooter contact={contact} />
  </main>;
}
