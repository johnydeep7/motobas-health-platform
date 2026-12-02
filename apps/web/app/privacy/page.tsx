import { SUPPORT_EMAIL } from '../_lib/support';

export const metadata = { title: 'الخصوصية وبياناتك | دليل مطوبس الطبي' };

export default function PrivacyPage() {
  return <main className="shell manage-page">
    <header className="topbar"><a href="/" className="brand">دليل مطوبس الطبي</a><nav className="top-links"><a href="/search">البحث</a></nav></header>
    <section className="manage-panel">
      <p className="eyebrow">خصوصية</p>
      <h1>بياناتك عندنا</h1>
      <h2>بنجمع إيه</h2>
      <p>الاسم ورقم الموبايل وبيانات الحجز (الخدمة والميعاد). مش بنطلب تشخيص ولا ملفات طبية.</p>
      <h2>بنستخدمها في إيه</h2>
      <p>عشان نأكد حجزك ونتواصل معاك بخصوصه، وعشان العيادة تستقبلك. مش بنبيع بياناتك ومش بنشاركها مع إعلانات.</p>
      <h2>مين بيشوفها</h2>
      <p>العيادة اللي حجزت عندها وإدارة المنصة للدعم بس.</p>
      <h2>إحصائيات الزيارات</h2>
      <p>بنعد زيارات الصفحات العامة بأداة بدون كوكيز وبدون أي بيانات حجز أو بيانات شخصية.</p>
      <h2>حذف بياناتك</h2>
      <p>كلم العيادة، أو راسل إدارة الدليل على <a href={`mailto:${SUPPORT_EMAIL}`} dir="ltr">{SUPPORT_EMAIL}</a> وهنمسح أو نعدل بياناتك على طلبك.</p>
      <p className="hint">نص مبدئي وبيتراجع قانونيًا قبل الإطلاق الرسمي.</p>
    </section>
  </main>;
}
