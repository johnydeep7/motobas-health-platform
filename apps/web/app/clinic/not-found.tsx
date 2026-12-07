/** A place that is not published, or a link that lost its id: a real 404 so Google drops the page instead of indexing an empty one. */
export default function ClinicNotFound() {
  return <main className="shell search-page">
    <header className="topbar"><a href="/" className="brand">دليل مطوبس الطبي</a><nav className="top-links"><a href="/search">البحث</a><a href="/directory">دليل الأماكن</a></nav></header>
    <section className="manage-panel">
      <p className="eyebrow">بيانات المكان</p>
      <h1>الصفحة دي مش متاحة</h1>
      <p className="intro">المكان ده مش موجود أو مش منشور دلوقتي. جرّب تدور عليه من البحث.</p>
      <a className="cta cta-brand" style={{ color: '#fff' }} href="/search">ابحث في الخدمات المتاحة</a>
    </section>
  </main>;
}
