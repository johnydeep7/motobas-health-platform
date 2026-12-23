'use client';

import SiteHeader from './_components/SiteHeader';

/**
 * What a visitor sees when a page could not be built. This is deliberately not the 404 page: the API runs on a
 * free instance that sleeps, so "we could not reach our own data" is a temporary fault on our side, not a page
 * that does not exist. Answering 404 for a real place is how a directory loses that place from Google.
 */
export default function PageError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="shell">
      <SiteHeader />
      <section className="manage-panel">
        <p className="eyebrow">مشكلة مؤقتة</p>
        <h1>تعذّر فتح الصفحة الآن</h1>
        <p className="intro">المشكلة لدينا وليست لديك. أعد المحاولة بعد قليل، وإن استمرت فاكتب إلينا من صفحة التواصل.</p>
        <div className="place-actions">
          <button type="button" className="btn btn-brand" onClick={reset}>
            أعد المحاولة
          </button>
          <a className="btn btn-ghost" href="/">
            الرئيسية
          </a>
          <a className="btn btn-ghost" href="/contact">
            تواصل معنا
          </a>
        </div>
      </section>
    </main>
  );
}
