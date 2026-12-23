import type { Metadata } from 'next';
import InboundForm from '../_components/InboundForm';
import SiteFooter from '../_components/SiteFooter';
import { PARTNER_TYPES } from '../_lib/inbound';
import { getSiteContact } from '../_lib/site-contact';
import { absoluteUrl } from '../_lib/site';
import { shareCard } from '../_lib/seo';
import SiteHeader from '../_components/SiteHeader';

const TITLE = 'كن شريك نجاح';
const DESCRIPTION = 'عيادة، معمل، صيدلية، مركز أشعة أو شريك تسويقي: أرسل طلب شراكة مع ميعاد، وسنتصل بك على رقمك.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: absoluteUrl('/partner') },
  robots: { index: true, follow: true },
  ...shareCard({ title: TITLE, description: DESCRIPTION, url: absoluteUrl('/partner') }),
};

const offers = [
  { title: 'صفحة للمكان', text: 'خدماتك وأسعارك ومواعيدك وصور المكان، ويصل إليها الناس من البحث في جوجل ومن ميعاد.' },
  { title: 'مواعيد وحجز', text: 'استقبل حجوزات من الموقع والتطبيق، وأكدها أو غيّرها من شاشة موظفين واحدة.' },
  { title: 'تقارير', text: 'حجوزاتك وزيارات صفحتك وأوقات الذروة، بأرقام يمكنك بناء قرار عليها.' },
];

export default async function PartnerPage() {
  const contact = await getSiteContact();
  return (
    <main className="shell manage-page form-page">
      <SiteHeader />

      <section className="results-head page-head">
        <p className="eyebrow">شراكة</p>
        <h1 className="page-title">كن شريك نجاح</h1>
        <p>تصل المنصة المريض بأقرب مكان طبي في مطوبس وقراها. وإذا كان لديك مكان أو خدمة تقدمها لأهل المركز، فأرسل لنا وسنتصل بك.</p>
      </section>

      <section className="landing" aria-labelledby="offer-title">
        <div className="section-heading">
          <h2 id="offer-title">ما يحصل عليه الشريك</h2>
        </div>
        <div className="cards">
          {offers.map((item) => (
            <article className="category" key={item.title}>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </article>
          ))}
        </div>
      </section>

      <InboundForm
        kind="partner"
        submitLabel="أرسل طلب الشراكة"
        successTitle="وصلنا طلب الشراكة"
        successLines={[
          'سنراجع الطلب ونتصل بك على رقم الموبايل الذي كتبته.',
          'إذا كان المكان عيادة أو معملًا، يمكنك تسجيله بنفسك من صفحة تسجيل العيادات وانتظار التفعيل بعد المراجعة.',
          'لا يلزم أن يكون المكان طبيًا: الشريك التسويقي وأي نوع آخر نقرأه بالطريقة نفسها.',
        ]}
      />

      <section className="landing" aria-labelledby="types-title">
        <div className="section-heading">
          <h2 id="types-title">الأنواع التي نعمل معها</h2>
        </div>
        <div className="chips" aria-label="أنواع الشركاء">
          {PARTNER_TYPES.map((type) => (
            <span className="chip" key={type.value}>
              {type.label}
            </span>
          ))}
        </div>
        <p className="hint">
          وإذا لم يكن نوعك في القائمة، فاختر «غير ذلك» واكتب نوعك في الملاحظات. لا نرفض أحدًا لأن نوعه غير موجود في الاختيارات.
        </p>
        <p>
          <a className="cta cta-brand" href="/register-clinic">
            عيادة أو معمل أو صيدلية؟ سجّله بنفسك
          </a>
        </p>
      </section>

      <SiteFooter contact={contact} />
    </main>
  );
}
