import type { Metadata } from 'next';
import BrandLockup from './_components/BrandLockup';
import SiteFooter from './_components/SiteFooter';
import { homeMetadata, jsonLdScript, siteJsonLd } from './_lib/seo';
import { getSiteContact } from './_lib/site-contact';
import { getFeatures } from './_lib/features';
import { getAd } from './_lib/ads';
import { getHomeBlocks, getHomepage, sectionOf } from './_lib/homepage';
import {
  HomeBanner, HomeBest, HomeFaq, HomeOffers, HomeOpenNow, HomePartner, HomeSlots, HomeSpecialties, HomeStats, HomeSteps, HomeWidget,
} from './_components/HomeSections';

/**
 * The home page the owner approved: his headline, then the sections in the order he arranged in the panel.
 *
 * Every word and every number on it comes from somewhere real. The copy and the order come from the settings row he
 * edits himself; the figures, the places open now and the running offers are counted by the API at the moment the page
 * is built. A section with nothing true to show draws nothing, so a quiet day looks quiet rather than broken.
 */
export const dynamic = 'force-dynamic';

const directoryOn = process.env.PUBLIC_DIRECTORY_ENABLED === 'true';

/** The page carries the site's own name, description, canonical link and share card. The city lives here, not in the H1. */
export function generateMetadata(): Metadata { return homeMetadata(); }

export default async function HomePage() {
  const [contact, page, features, blocks] = await Promise.all([getSiteContact(), getHomepage(), getFeatures(), getHomeBlocks()]);
  // The banner is only asked for when the owner's switch is on, so with it off this page makes no extra request.
  const homeAd = features.ADS_HOME_BANNER ? await getAd('HOME_BANNER') : null;
  const { settings, stats, specialities, openNow, slots, offers, faqs } = page;

  /**
   * The quick words as they will be drawn. «مواعيد النهاردة» points at the appointments section, and on a day when no
   * clinic has a free appointment that section is not on the page, so the chip would scroll nowhere. It falls back to
   * the search page instead, which always lists the places that take bookings.
   */
  const slotsDrawn = slots.mode === 'OPEN' && slots.items.length > 0 && sectionOf(page, 'slots').enabled;
  const chips = settings.quickChips.map((chip) => (chip.href === '#today-slots' && !slotsDrawn ? { ...chip, href: '/search' } : chip));

  const draw = (key: string) => {
    const section = sectionOf(page, key);
    if (!section.enabled) return null;
    switch (key) {
      case 'stats': return <HomeStats stats={stats} trustLine={settings.trustLineAr} />;
      case 'slots': return <HomeSlots slots={slots} />;
      // A limit of zero means every section: the owner's list is the taxonomy, and the grid shows all of it unless he
      // caps it in the panel.
      case 'specialties': return <HomeSpecialties specialities={section.limit > 0 ? specialities.slice(0, section.limit) : specialities} />;
      case 'openNow': return <HomeOpenNow openNow={{ ...openNow, items: openNow.items.slice(0, Math.max(0, section.limit)) }} />;
      case 'banner': return <HomeBanner ad={homeAd} />;
      case 'offers': return <HomeOffers offers={offers.slice(0, Math.max(0, section.limit))} />;
      case 'steps': return <HomeSteps steps={section.steps ?? []} />;
      case 'widget': return <HomeWidget section={section} />;
      case 'partner': return <HomePartner section={section} />;
      case 'faq': return <HomeFaq faqs={faqs} limit={section.limit} />;
      default: return null;
    }
  };

  return (
    <main className="shell">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(siteJsonLd()) }} />
      <header className="topbar home-topbar">
        <a href="/" className="brand-home" aria-label="ميعاد"><BrandLockup compact /></a>
        <nav className="top-links" aria-label="روابط الموقع">
          <a href="/directory">التخصصات</a>
          {directoryOn && <a href="/directory">الدليل</a>}
          <a href="#know-your-turn">اعرف دورك</a>
          <a href="/register-clinic">للعيادات</a>
          <a href="/contact">تواصل</a>
        </nav>
        <a className="btn btn-accent header-cta" href="/search">احجز موعدًا</a>
      </header>

      <section className="home-hero">
        {/* The greeting the owner chose for the app, word for word: the site opens the same way the app does. */}
        {settings.greetingAr && <p className="home-greeting">{settings.greetingAr}</p>}
        <p className="home-kicker">دليل مطوبس الطبي</p>
        <h1>{settings.headlineAr}</h1>
        <p className="intro">{settings.sublineAr}</p>
        <form className="search" action="/search" method="get" role="search">
          <label className="sr-only" htmlFor="home-search">ابحث في الدليل</label>
          <input id="home-search" name="q" type="search" placeholder={settings.searchPlaceholderAr} autoComplete="off" />
          <button type="submit">ابحث</button>
        </form>
        <p className="note">مطوبس وقُراها</p>
        {chips.length > 0 && <div className="chips">
          {chips.map((chip) => <a className="chip" key={`${chip.label}-${chip.href}`} href={chip.href}>{chip.label}</a>)}
        </div>}
      </section>

      {/* «الأفضل» and what customers said, above the categories: the owner's words, not a template's. */}
      <HomeBest blocks={blocks} />

      {settings.sections.map((section) => <div key={section.key}>{draw(section.key)}</div>)}

      <SiteFooter contact={contact} rankingNote={settings.rankingNoteAr} />
    </main>
  );
}
