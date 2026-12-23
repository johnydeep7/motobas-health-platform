import SiteHeader from '../_components/SiteHeader';

/** A place that is not published, or a link that lost its id: a real 404 so Google drops the page instead of indexing an empty one. */
export default function ClinicNotFound() {
  return (
    <main className="shell search-page">
      <SiteHeader />
      <section className="manage-panel">
        <p className="eyebrow">بيانات المكان</p>
        <h1>الصفحة دي مش متاحة</h1>
        <p className="intro">المكان ده مش موجود أو مش منشور دلوقتي. جرّب تدور عليه من البحث.</p>
        <a className="btn btn-brand" href="/search">
          ابحث في الخدمات المتاحة
        </a>
      </section>
    </main>
  );
}
