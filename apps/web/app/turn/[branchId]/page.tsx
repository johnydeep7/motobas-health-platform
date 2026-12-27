import type { Metadata } from 'next';
import SiteHeader from '../../_components/SiteHeader';
import SiteFooter from '../../_components/SiteFooter';
import PageHead from '../../_components/PageHead';
import TurnPanel from '../../_components/TurnPanel';
import { getSiteContact } from '../../_lib/site-contact';

export const metadata: Metadata = {
  title: 'الدور في العيادة',
  description: 'امسح الكود على باب العيادة وشوف دورك في القايمة دلوقتي.',
  // A live queue for one clinic at one moment is not a page for a search engine.
  robots: { index: false, follow: false },
};

export default async function TurnPage({ params }: { params: Promise<{ branchId: string }> }) {
  const { branchId } = await params;
  const contact = await getSiteContact();
  return (
    <main className="shell">
      <SiteHeader />
      <PageHead
        kicker="على الباب"
        title="الدور في العيادة"
        sub="القايمة اللي قدامك هي نفس القايمة اللي على شاشة الاستقبال، وبتتحدث لوحدها."
      />
      <section className="results-list">
        <TurnPanel branchId={branchId} />
      </section>
      <SiteFooter contact={contact} />
    </main>
  );
}
