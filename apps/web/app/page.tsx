import { Fragment } from 'react';
import type { Metadata } from 'next';
import SiteFooter from './_components/SiteFooter';
import { homeMetadata, jsonLdScript, siteJsonLd } from './_lib/seo';
import { getSiteTexts, textReader } from './_lib/texts';
import { getSiteContact } from './_lib/site-contact';
import { getFeatures } from './_lib/features';
import { getAd } from './_lib/ads';
import { CHIP_SECTION_KEYS, getHomepage, sectionOf } from './_lib/homepage';
import AdBanner from './_components/AdBanner';
import SiteHeader from './_components/SiteHeader';
import {
  HomeBanner,
  HomeBest,
  HomeChallenge,
  HomeFaq,
  HomeFeatured,
  HomeOffers,
  HomeOpenNow,
  HomePartner,
  HomeSlots,
  HomeSpecialties,
  HomeStats,
  HomeSteps,
  HomeWidget,
} from './_components/HomeSections';

/**
 * The home page the owner approved: his headline, then the sections in the order he arranged in the panel.
 *
 * Every word and every number on it comes from somewhere real. The copy and the order come from the settings row he
 * edits himself; the figures, the places open now and the running offers are counted by the API at the moment the page
 * is built. A section with nothing true to show draws nothing, so a quiet day looks quiet rather than broken.
 */
export const dynamic = 'force-dynamic';

/** The page carries the site's own name, description, canonical link and share card. The city lives here, not in the H1. */
export function generateMetadata(): Metadata {
  return homeMetadata();
}

export default async function HomePage() {
  const [contact, page, features, siteTexts] = await Promise.all([getSiteContact(), getHomepage(), getFeatures(), getSiteTexts()]);
  // The two ad spaces are asked for together, and each one only when its own switch is on, so a page with nothing in
  // that space makes no extra request and a page with both does not wait for one and then the other.
  const [homeAd, chipsAd] = await Promise.all([
    features.ADS_HOME_BANNER ? getAd('HOME_BANNER') : null,
    features.ADS_HOME_CHIPS_BANNER ? getAd('HOME_CHIPS_BANNER') : null,
  ]);
  const { settings, stats, specialities, openNow, slots, offers, faqs } = page;

  /**
   * The quick words as they will be drawn: the ones he left on, in his order.
   *
   * «مواعيد النهاردة» points at the appointments section, and on a day when no clinic has a free appointment that
   * section is not on the page, so the chip would scroll nowhere. It falls back to the search page instead, which always
   * lists the places that take bookings. A word that jumps to any other section he switched off is not drawn at all,
   * for the same reason: a chip that lands on nothing is worse than one that is not there.
   */
  const slotsDrawn = slots.mode === 'OPEN' && slots.items.length > 0 && sectionOf(page, 'slots').enabled;
  const chips = settings.quickChips
    .filter((chip) => chip.enabled)
    .flatMap((chip) => {
      if (chip.kind !== 'section') return [chip];
      if (chip.target === 'today-slots') return [slotsDrawn ? chip : { ...chip, href: '/search' }];
      const sectionKey = CHIP_SECTION_KEYS[chip.target];
      return !sectionKey || sectionOf(page, sectionKey).enabled ? [chip] : [];
    });

  const draw = (key: string) => {
    const section = sectionOf(page, key);
    if (!section.enabled) return null;
    switch (key) {
      case 'blocks':
        return <HomeBest blocks={page.blocks} texts={siteTexts} />;
      case 'featured':
        return <HomeFeatured featured={page.featured} texts={siteTexts} />;
      case 'stats':
        return <HomeStats stats={stats} trustLine={settings.trustLineAr} texts={siteTexts} />;
      case 'challenge':
        return <HomeChallenge challenge={page.challenge} texts={siteTexts} />;
      case 'slots':
        return <HomeSlots slots={slots} texts={siteTexts} />;
      // A limit of zero means every section: the owner's list is the taxonomy, and the grid shows all of it unless he
      // caps it in the panel.
      case 'specialties':
        return <HomeSpecialties specialities={section.limit > 0 ? specialities.slice(0, section.limit) : specialities} texts={siteTexts} />;
      case 'openNow':
        return <HomeOpenNow openNow={{ ...openNow, items: openNow.items.slice(0, Math.max(0, section.limit)) }} texts={siteTexts} />;
      case 'banner':
        return <HomeBanner ad={homeAd} />;
      case 'offers':
        return <HomeOffers offers={offers.slice(0, Math.max(0, section.limit))} texts={siteTexts} />;
      case 'steps':
        return <HomeSteps steps={section.steps ?? []} texts={siteTexts} />;
      case 'widget':
        return <HomeWidget section={section} />;
      case 'partner':
        return <HomePartner section={section} texts={siteTexts} />;
      case 'faq':
        return <HomeFaq faqs={faqs} limit={section.limit} texts={siteTexts} />;
      default:
        return null;
    }
  };

  return (
    <main className="shell">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(siteJsonLd()) }} />
      <SiteHeader />

      <section className="home-hero">
        {/*
          His four lines, in the order he set on 20 December: the slogan first and biggest, because it is the one thing a
          visitor should read, then the promise it makes, then the greeting, then the directory line as the smallest of
          them. They come from the settings row he edits, so their words are his and their order is the page's.
        */}
        {/*
          A line he cleared is not drawn at all: an empty heading leaves the gap of a line nobody wrote, and the panel
          is the one place he can put the line back. Only a line that was never saved keeps the approved wording.
        */}
        {settings.headlineAr && <h1 className="hero-line hero-slogan">{settings.headlineAr}</h1>}
        {settings.sublineAr && <p className="hero-line hero-promise">{settings.sublineAr}</p>}
        {settings.greetingAr && <p className="hero-line home-greeting">{settings.greetingAr}</p>}
        {settings.kickerAr && <p className="hero-line home-kicker">{settings.kickerAr}</p>}
        <form className="search" action="/search" method="get" role="search">
          <label className="sr-only" htmlFor="home-search">
            ابحث في الدليل
          </label>
          <input id="home-search" name="q" type="search" placeholder={settings.searchPlaceholderAr} autoComplete="off" />
          <button type="submit">ابحث</button>
        </form>
        <p className="note">مطوبس وقُراها</p>
        {/* One line about how a time gets confirmed. It promises nothing fixed: every place carries its own badge, so
            the sentence stays true when a clinic switches between the two modes. */}
        <p className="home-book-mode" data-home-book-mode>
          {textReader(siteTexts)('home.bookMode')}
        </p>
        {chips.length > 0 && (
          <div className="chips">
            {chips.map((chip) => (
              <a className="chip" key={`${chip.label}-${chip.href}`} href={chip.href}>
                {chip.label}
              </a>
            ))}
          </div>
        )}
        {/* The block under the words: one ready-made picture, with its own dates and its own switch. */}
        {chipsAd && (
          <div className="home-chips-banner">
            <AdBanner ad={chipsAd} space="home" />
          </div>
        )}
      </section>

      {/* The sections are direct children of <main> so the stylesheet can alternate their surfaces down the page. */}
      {settings.sections.map((section) => (
        <Fragment key={section.key}>{draw(section.key)}</Fragment>
      ))}

      <SiteFooter contact={contact} rankingNote={settings.rankingNoteAr} />
    </main>
  );
}
