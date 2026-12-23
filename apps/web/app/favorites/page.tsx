import type { Metadata } from 'next';
import SiteHeader from '../_components/SiteHeader';
import SiteFooter from '../_components/SiteFooter';
import PageHead from '../_components/PageHead';
import FavoritesList from '../_components/FavoritesList';
import { getSiteContact } from '../_lib/site-contact';

export const metadata: Metadata = {
  title: 'المفضلة',
  description: 'الأماكن اللي حفظتها على الجهاز ده: عيادات ومعامل وصيدليات في مطوبس وقرى المركز، من غير حساب.',
  // A list that lives on one device is nobody else's page: it stays out of the index.
  robots: { index: false, follow: false },
};

export default async function FavoritesPage() {
  const contact = await getSiteContact();
  return (
    <main className="shell">
      <SiteHeader />
      <PageHead kicker="على جهازك" title="المفضلة" sub="الأماكن اللي حفظتها، من غير حساب ومن غير ما تسجل دخول." />
      <section className="results-list">
        <FavoritesList />
      </section>
      <SiteFooter contact={contact} />
    </main>
  );
}
