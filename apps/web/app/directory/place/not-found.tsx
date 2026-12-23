import SiteHeader from '../../_components/SiteHeader';

/** A place that is not in the public directory: a real 404 so Google drops the page. */
export default function PlaceNotFound() {
  return (
    <main className="shell search-page">
      <SiteHeader />
      <section className="manage-panel">
        <p className="eyebrow">تفاصيل المكان</p>
        <h1>الصفحة دي مش متاحة</h1>
        <p className="intro">المكان ده مش موجود في ميعادك أو اتشال.</p>
        <a className="btn btn-brand" href="/directory">
          ارجع لميعادك
        </a>
      </section>
    </main>
  );
}
