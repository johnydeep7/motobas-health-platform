import SiteHeader from './_components/SiteHeader';

export default function NotFound() {
  return (
    <main className="shell">
      <SiteHeader extra={[{ href: '/staff', label: 'دخول الموظفين' }]} />
      <section className="manage-panel">
        <p className="eyebrow">404</p>
        <h1>هذه الصفحة غير موجودة</h1>
        <p className="intro">قد يكون الرابط قديمًا أو مكتوبًا بشكل خاطئ. يمكنك العودة إلى الصفحة الرئيسية أو البحث عن الخدمة التي تحتاجها.</p>
        <div className="place-actions">
          <a className="btn btn-brand" href="/">الرئيسية</a>
          <a className="btn btn-ghost" href="/search">ابحث عن خدمة</a>
        </div>
      </section>
    </main>
  );
}
