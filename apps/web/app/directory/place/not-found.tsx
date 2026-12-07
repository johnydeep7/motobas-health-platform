/** A place that is not in the public directory: a real 404 so Google drops the page. */
export default function PlaceNotFound() {
  return <main className="shell search-page">
    <header className="topbar"><a href="/" className="brand">دليل مطوبس الطبي</a><nav className="top-links"><a href="/search">البحث</a><a href="/directory">دليل الأماكن</a></nav></header>
    <section className="manage-panel">
      <p className="eyebrow">تفاصيل المكان</p>
      <h1>الصفحة دي مش متاحة</h1>
      <p className="intro">المكان ده مش موجود في الدليل أو اتشال.</p>
      <a className="cta cta-brand" style={{ color: '#fff' }} href="/directory">ارجع لدليل الأماكن</a>
    </section>
  </main>;
}
