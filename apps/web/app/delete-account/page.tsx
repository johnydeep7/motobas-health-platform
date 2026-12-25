import type { Metadata } from 'next';
import { absoluteUrl } from '../_lib/site';
import { SUPPORT_EMAIL } from '../_lib/support';
import EraseForm from './EraseForm';
import SiteFooter from '../_components/SiteFooter';
import { getSiteContact } from '../_lib/site-contact';
import SiteHeader from '../_components/SiteHeader';

/**
 * The deletion page Google Play asks for: reachable without the app, naming the product, with a real way to ask for
 * deletion on it. It is honest about the three routes that exist (in the app, from here with the booking's own code,
 * or by email) and about what stays, because a page that promises a self-service delete the product cannot do is worse
 * than no page: the reviewer checks, and the promise is the thing that gets rejected.
 */
export const metadata: Metadata = {
  title: 'حذف بياناتك',
  description:
    'إزاي تمسح بياناتك من ميعاد: من التطبيق، أو من هنا برقم الحجز ورمز الإدارة، أو بطلب على الإيميل، وإيه اللي بيتمسح وإيه اللي بيفضل.',
  alternates: { canonical: absoluteUrl('/delete-account') },
  robots: { index: true, follow: true },
};

/** A request email the patient sends from their own mailbox, prefilled so they do not have to guess what we need. */
const MAILTO = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('طلب حذف بيانات - ميعاد')}&body=${encodeURIComponent('الاسم:\nرقم الموبايل اللي حجزت بيه:\nرقم الحجز (لو معاك):\n\nعايز أمسح بياناتي من ميعاد.')}`;

export default async function DeleteAccountPage() {
  return (
    <main className="shell manage-page">
      <SiteHeader />
      <article className="policy legal">
        <p className="eyebrow">الخصوصية وبياناتك</p>
        <h1 className="page-title">حذف بياناتك</h1>
        <p className="legal-updated">آخر تحديث: 10 ديسمبر 2026</p>
        <p className="intro">
          الصفحة دي هي طريق حذف البيانات لتطبيق وموقع «ميعاد». تقدر تمسح بياناتك بنفسك في دقيقة من التطبيق أو من هنا، ولو مش معاك بيانات
          الحجز تبعت لنا طلب على الإيميل وبننفذه.
        </p>

        <section>
          <h2>١) الأسرع: من جوه التطبيق</h2>
          <ul>
            <li>
              <strong>لو إنت مريض:</strong> افتح التطبيق ← «حجوزاتي» ← «الخصوصية وبياناتي» ← «امسح بياناتي». بيمسح اسمك ورقم موبايلك من كل
              حجز محفوظ على الموبايل ده، ويوقف أي رسالة تذكير لسه مابعتتش.
            </li>
            <li>
              <strong>لو إنت عيادة أو موظف:</strong> افتح التطبيق ← «الحساب» ← «حذف حسابي». بيتشال حسابك ودخولك وكل الجلسات المفتوحة،
              وبيانات العيادة وحجوزاتها بتفضل زي ما هي.
            </li>
          </ul>
        </section>

        <section>
          <h2>٢) من غير التطبيق: امسح بنفسك من هنا</h2>
          <p>
            المريض مش بيعمل حساب عندنا، فإثبات إن البيانات بتاعتك هو رقم الحجز ورمز الإدارة اللي وصلك مع الحجز. لو معاك الاتنين، امسح
            بياناتك من هنا على طول، من غير ما تكلّم حد.
          </p>
          <EraseForm />
        </section>

        <section>
          <h2>٣) لو مش معاك رقم الحجز أو الرمز</h2>
          <p>
            ابعت لنا طلب على{' '}
            <a href={`mailto:${SUPPORT_EMAIL}`} dir="ltr">
              {SUPPORT_EMAIL}
            </a>
            ، واكتب فيه اسمك ورقم الموبايل اللي حجزت بيه، ورقم الحجز لو معاك. بنتحقق من الطلب وبنمسح البيانات خلال ٣٠ يوم على الأكثر، وبنرد
            عليك على نفس الإيميل.
          </p>
          <p>
            <a className="cta cta-brand" href={MAILTO}>
              افتح رسالة طلب الحذف جاهزة
            </a>
          </p>
          <p className="note">الرابط بيفتح برنامج الإيميل عندك برسالة مكتوبة، ومحتاج تبعت الرسالة بنفسك بعد ما تكمّل بياناتك.</p>
        </section>

        <section>
          <h2>إيه اللي بيتمسح</h2>
          <ul>
            <li>اسمك من الحجز (بيتحول لـ«محذوف») ورقم موبايلك (بيتشال ويستبدل برقم مش صالح، ومحدش يقدر يتصل بيه أو يبعتله).</li>
            <li>ملف المريض اللي فيه اسمك ورقمك، لو مفيش حجز تاني بيشاور عليه.</li>
            <li>اسمك من إشعارات العيادة، وعنوان الرسائل في سجل الرسائل، وأي رسالة تذكير لسه مابعتتش بتتلغي.</li>
            <li>بيانات التحقق من الرقم (كود التحقق) والموافقة المرتبطة بالرقم.</li>
          </ul>
        </section>

        <section>
          <h2>إيه اللي بيفضل، وليه</h2>
          <ul>
            <li>الحجز نفسه بيفضل عند العيادة برقمه وميعاده وحالته، من غير اسمك ورقمك، عشان سجلات العيادة والمواعيد.</li>
            <li>سجل تدقيق بيقول إن البيانات اتمسحت، من غير أي بيانات شخصية فيه.</li>
            <li>
              مدة الاحتفاظ بحجوزات العيادة زي ما هي مكتوبة في <a href="/privacy">سياسة الخصوصية</a>، وأقصاها ٢٤ شهر من تاريخ الميعاد.
            </li>
            <li>
              الحجز الجاي مش بيتلغي بمسح البيانات. لو مش هتروح، الغيه الأول من «حجوزاتي» أو من صفحة{' '}
              <a href="/manage-booking">إدارة الحجز</a>.
            </li>
          </ul>
        </section>

        <section>
          <h2>حساب عيادة أو موظف</h2>
          <p>
            الحذف من التطبيق بيشيل حسابك ودخولك وكل الجلسات المفتوحة على كل الأجهزة. ولو مش قادر تدخل، ابعت طلب من الإيميل اللي فوق وهنمسح
            الحساب بعد التحقق من إنه حسابك.
          </p>
          <p>
            استثناء واحد: لو إنت المالك الوحيد لعيادة فيها حجوزات جاية، الحذف بيتمنع لأن العيادة هتفضل من غير مالك. في الحالة دي بنقولك
            بالعربي إنك تنقل ملكية العيادة لحد تاني أو تكلمنا، ومفيش أي حاجة بتتمسح قبل كده.
          </p>
        </section>

        <section>
          <h2>التواصل معانا</h2>
          <p>
            لأي سؤال عن البيانات أو عن الصفحة دي، ابعت على{' '}
            <a href={`mailto:${SUPPORT_EMAIL}`} dir="ltr">
              {SUPPORT_EMAIL}
            </a>
            . بنرد على كل رسالة.
          </p>
          <p>
            <a href="/privacy">اقرأ سياسة الخصوصية</a> · <a href="/terms">اقرأ شروط الاستخدام</a>
          </p>
        </section>
      </article>
      <SiteFooter contact={await getSiteContact()} />
    </main>
  );
}
