export default function NotFound() {
  return (
    <main className="shell">
      <header className="topbar"><a href="/" className="brand">ميعاد</a><nav className="top-links"><a href="/search">البحث</a><a href="/manage-booking">إدارة الحجز</a><a href="/staff">دخول الموظفين</a></nav></header>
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
