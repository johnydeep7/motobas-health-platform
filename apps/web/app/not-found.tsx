import SiteHeader from './_components/SiteHeader';

export default function NotFound() {
  return (
    <main className="shell">
      <SiteHeader extra={[{ href: '/staff', label: 'دخول الموظفين' }]} />
      <section className="manage-panel">
        <p className="eyebrow">404</p>
        <h1>هذه الصفحة غير موجودة</h1>
        <p className="intro">قد يكون الرابط قديمًا أو مكتوبًا بشكل خاطئ. يمكنك العودة إلى الصفحة الرئيسية أو البحث عن الخدمة التي تحتاجها.</p>
        <p style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 18 }}>
          <a className="cta cta-brand" style={{ color: '#fff' }} href="/">الرئيسية</a>
          <a className="cta" href="/search">ابحث عن خدمة</a>
        </p>
      </section>
    </main>
  );
}
