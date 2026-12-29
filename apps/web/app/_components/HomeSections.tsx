import AdBanner from './AdBanner';
import Section from './Section';
import SectionHeader from './SectionHeader';
import {
  PlaceCardActions,
  PlaceCardAddress,
  PlaceCardDivider,
  PlaceCardPhone,
  PlaceCardSlot,
  PlaceCardTags,
  PlaceCardTitle,
} from './PlaceCard';
import { PAID_LABEL_FEATURED, PAID_REASON_FEATURED } from '../_lib/paid-labels';
import HomeQueueWidget from './HomeQueueWidget';
import SpecialtyIcon from './SpecialtyIcon';
import type { PublicAd } from '../_lib/ads';
import { PlaceName } from '../_lib/place-name';
import type { HomepagePayload, HomepageSection, OfferCard, OpenNowCard, SlotCard, StatTile } from '../_lib/homepage';
import { KIND_AR } from '../_lib/kinds';
import { phoneDisplay, phoneTel, phoneWa } from '../_lib/clinic';
import { textReader, type SiteTexts } from '../_lib/texts';

/**
 * The home page's sections, one component each, drawn in the order the owner arranged in the panel.
 *
 * Two rules hold across all of them. A section with nothing true to show returns null rather than an empty box, so the
 * page never looks broken on a quiet day. And no section invents a figure, a time or a price: every number comes from
 * the payload the API counted a moment ago.
 */

const kindLabel = (kind: string) => KIND_AR[kind as keyof typeof KIND_AR] ?? '';

/** A sentence with a number or a date in it: the owner keeps the sentence, the figure is filled at draw time. */
const fill = (sentence: string, vars: Record<string, string>) => sentence.replace(/\{(\w+)\}/g, (_, key: string) => vars[key] ?? '');

const CAIRO = 'Africa/Cairo';
const dayKey = (date: Date) => date.toLocaleDateString('en-CA', { timeZone: CAIRO });
const clock = (date: Date) => date.toLocaleTimeString('ar-EG', { timeZone: CAIRO, hour: 'numeric', minute: '2-digit' });
const weekdayAr = (date: Date) => date.toLocaleDateString('ar-EG', { timeZone: CAIRO, weekday: 'long' });

/**
 * «١٠:٠٠ ص» for a time today, «بكرة ١٠:٠٠ ص» for tomorrow, and the weekday beyond that. A chip never says «النهاردة»
 * about a time that is not today: the label comes from the date the chip carries, not from where the chip sits.
 */
function slotLabel(iso: string, now: Date): string {
  const date = new Date(iso);
  const today = dayKey(now);
  const tomorrow = dayKey(new Date(now.getTime() + 86_400_000));
  const day = dayKey(date);
  if (day === today) return clock(date);
  if (day === tomorrow) return `بكرة ${clock(date)}`;
  return `${weekdayAr(date)} ${clock(date)}`;
}

/** «٢٠ دقيقة», «ساعة», «ساعة ونصف»: a duration a patient can read, never a raw number of minutes. */
function durationAr(minutes: number | null): string | null {
  if (!minutes || minutes <= 0) return null;
  if (minutes < 60) return `${minutes.toLocaleString('ar-EG')} دقيقة`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const hourText = hours === 1 ? 'ساعة' : hours === 2 ? 'ساعتين' : `${hours.toLocaleString('ar-EG')} ساعات`;
  if (!rest) return hourText;
  return `${hourText} و${rest.toLocaleString('ar-EG')} دقيقة`;
}

/**
 * «الأرقام الحقيقية»: the tiles the owner left on, each one counted at load, each one worded by him.
 *
 * A tile whose figure is zero is not drawn at all, and the API has already dropped those. The booking figure keeps its
 * own rule: below the threshold he set it is absent, never a zero dressed as news.
 */
export function HomeStats({ stats, trustLine, texts }: { stats: HomepagePayload['stats']; trustLine: string; texts?: SiteTexts }) {
  const t = textReader(texts ?? {});
  const tiles: StatTile[] = stats.tiles ?? [];
  if (!tiles.length) return null;
  return (
    <Section className="home-stats" labelledBy="home-stats-title">
      <h2 id="home-stats-title" className="sr-only">
        {t('home.stats.aria')}
      </h2>
      <ul className="stat-strip">
        {tiles.map((tile) => (
          <li key={tile.key} className="stat-tile">
            <strong>{tile.value.toLocaleString('ar-EG')}</strong>
            <span>{tile.labelAr}</span>
          </li>
        ))}
      </ul>
      <p className="note">{trustLine}</p>
      {stats.bookingsThisMonth !== null && (
        <p className="note">
          {fill(t('home.stats.bookings'), {
            count: stats.bookingsThisMonth.toLocaleString('ar-EG'),
            min: stats.minBookings.toLocaleString('ar-EG'),
          })}
        </p>
      )}
    </Section>
  );
}

/** One clinic with free appointments: who it is, what the appointment is for, and the soonest times as real chips. */
function SlotCardView({ card, now }: { card: SlotCard; now: Date }) {
  const duration = durationAr(card.durationMinutes);
  const kind = kindLabel(card.kind);
  const meta = [card.villageNameAr, kind].filter(Boolean).join(' · ');
  return (
    <article className="slot-card">
      {/* A place name can mix Arabic and Latin. It is drawn in the page's own direction, which is what makes an Arabic-first
        product read Arabic-first: the Latin run sits inside the line and its brackets stay where they belong. Letting the
        name pick its own direction instead put a Latin-first name's Arabic tail at the far right, which reads backwards
        on an Arabic page. */}
      <h3>
        <PlaceName name={card.nameAr} />
      </h3>
      {meta && <p className="place-meta">{meta}</p>}
      <p className="slot-service">
        <span>
          {card.serviceName}
          {duration ? ` · ${duration}` : ''}
        </span>
        <span className={card.bookingMode === 'DIRECT' ? 'slot-mode is-direct' : 'slot-mode'}>
          {card.bookingMode === 'DIRECT' ? 'يتأكد فورًا' : 'الحجز يتبعت للعيادة وتؤكده'}
        </span>
      </p>
      {card.price !== null && <p className="slot-price">{card.price.toLocaleString('ar-EG')} جنيهًا</p>}
      <div className="chips">
        {card.times.map((time) => (
          <a
            className="chip chip-time"
            key={time.slotId}
            href={`/book?service=${encodeURIComponent(time.serviceId)}&slot=${encodeURIComponent(time.slotId)}&at=${encodeURIComponent(time.startsAt)}&date=${dayKey(new Date(time.startsAt))}&mode=${card.bookingMode}`}
          >
            {slotLabel(time.startsAt, now)}
          </a>
        ))}
      </div>
      <a className="slot-all" href={card.href}>
        كل مواعيد العيادة
      </a>
    </article>
  );
}

/**
 * «مواعيد متاحة النهاردة»: the section that makes the page do something no other page here does.
 *
 * The times are the clinic's own published slots, read from the same table the booking page reads, so a chip is a real
 * appointment. When the soonest one is not today the heading says so («أقرب مواعيد متاحة») instead of claiming today,
 * and when there is nothing at all the section is not drawn.
 */
export function HomeSlots({ slots, texts }: { slots: HomepagePayload['slots']; texts?: SiteTexts }) {
  const t = textReader(texts ?? {});
  if (slots.mode !== 'OPEN' || !slots.items.length) return null;
  const now = new Date();
  return (
    <Section id="today-slots" labelledBy="slots-title">
      <SectionHeader
        eyebrow={t('home.slots.eyebrow')}
        title={slots.today ? t('home.slots.title.today') : t('home.slots.title.next')}
        sub={slots.today ? t('home.slots.sub.today') : t('home.slots.sub.next')}
        action={{ label: t('home.slots.more'), href: '/search' }}
        titleId="slots-title"
      />
      <div className="slot-list">
        {slots.items.map((card) => (
          <SlotCardView key={card.branchId} card={card} now={now} />
        ))}
      </div>
      <p className="note">{t('home.slots.note')}</p>
    </Section>
  );
}

/** «مكان» for 11 and above, «أماكن» for 3 to 10, «مكان» for one and two: the count reads as Arabic, not as a label. */
function placeWord(count: number): string {
  return count === 1 || count === 2 || count >= 11 ? 'مكان' : 'أماكن';
}

export function HomeSpecialties({ specialities, texts }: { specialities: HomepagePayload['specialities']; texts?: SiteTexts }) {
  const t = textReader(texts ?? {});
  if (!specialities.length) return null;
  return (
    <Section id="specialties" labelledBy="specialties-title">
      <SectionHeader
        eyebrow={t('home.specialties.eyebrow')}
        title={t('home.specialties.title')}
        sub={t('home.specialties.sub')}
        action={{ label: t('home.specialties.more'), href: '/directory' }}
        titleId="specialties-title"
      />
      <div className="specialty-grid">
        {specialities.map((speciality) => (
          <a className="specialty-tile" key={speciality.key} href={speciality.href} data-specialty-tile={speciality.key}>
            {/* The mark above the name, in the brand teal: a tooth for «أسنان», a heart for «قلب وأوعية دموية». It is what
            makes the tile readable at a glance, and it is drawn above the words rather than behind them, because a mark
            under a thirteen-pixel label is a smudge, not a picture. A section with nothing in it yet keeps its mark in
            the muted grey, so the eye still lands first on the sections that have places today. */}
            <SpecialtyIcon name={speciality.key} className={speciality.count > 0 ? 'specialty-icon' : 'specialty-icon is-quiet'} />
            <span className="specialty-name">{speciality.nameAr}</span>
            {/* A section with nothing in it yet says so in the same small type the count uses: «مفيش دلوقتي». A patient who
            needs an eye doctor learns the truth in one glance, and the tile never disappears without teaching him
            anything. It never prints «٠», which reads as a closed door. */}
            {speciality.count > 0 ? (
              <small className="specialty-count">
                {speciality.count.toLocaleString('ar-EG')} <span className="specialty-unit">{placeWord(speciality.count)}</span>
              </small>
            ) : (
              <small className="specialty-count is-empty">{t('home.specialties.empty')}</small>
            )}
          </a>
        ))}
      </div>
    </Section>
  );
}

function OpenNowCardView({ card, mode }: { card: OpenNowCard; mode: 'OPEN' | 'LATER' }) {
  const kind = kindLabel(card.kind);
  return (
    <article className="place-card">
      <PlaceCardTags>
        {kind && <span className="result-type">{kind}</span>}
        {card.specialtyAr && card.specialtyAr !== kind && <span className="facility-card-specialty">{card.specialtyAr}</span>}
      </PlaceCardTags>
      <PlaceCardTitle href={`/directory/place/${card.id}`} name={card.nameAr} />
      <PlaceCardAddress>{card.villageNameAr}</PlaceCardAddress>
      <PlaceCardSlot href={`/directory/place/${card.id}`}>{mode === 'OPEN' ? `يقفل ${card.clock}` : `يفتح ${card.clock}`}</PlaceCardSlot>
      {card.phone && <PlaceCardPhone href={phoneTel(card.phone)} label={phoneDisplay(card.phone)} />}
      <PlaceCardDivider />
      <PlaceCardActions>
        <a className="btn btn-brand" href={`/directory/place/${card.id}`}>
          التفاصيل
        </a>
      </PlaceCardActions>
    </article>
  );
}

/**
 * «مفتوح الآن», built on published opening hours and nothing else. The only time on a card is a closing time that the
 * place published; the page never shows an appointment time here, because it only knows those for the few places that
 * take online bookings.
 */
export function HomeOpenNow({ openNow, texts }: { openNow: HomepagePayload['openNow']; texts?: SiteTexts }) {
  const t = textReader(texts ?? {});
  if (openNow.mode === 'NONE' || !openNow.items.length) return null;
  const open = openNow.mode === 'OPEN';
  return (
    <Section id="open-now" labelledBy="open-now-title">
      <SectionHeader
        eyebrow={t('home.openNow.eyebrow')}
        title={open ? t('home.openNow.title.open') : t('home.openNow.title.later')}
        sub={
          open ? fill(t('home.openNow.sub.open'), { count: openNow.publishedHours.toLocaleString('ar-EG') }) : t('home.openNow.sub.later')
        }
        titleId="open-now-title"
      />
      <div className="place-list">
        {openNow.items.map((card) => (
          <OpenNowCardView key={card.id} card={card} mode={open ? 'OPEN' : 'LATER'} />
        ))}
      </div>
      <p className="note">{t('home.openNow.note')}</p>
    </Section>
  );
}

function OfferCardView({ offer, texts }: { offer: OfferCard; texts?: SiteTexts }) {
  const t = textReader(texts ?? {});
  const money = (value: number) => value.toLocaleString('ar-EG');
  const ends = new Date(`${offer.endsOn}T00:00:00Z`).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' });
  return (
    <article className="offer-card">
      <span className="paid-mark">{PAID_LABEL_FEATURED}</span>
      <h3>
        <PlaceName name={offer.titleAr} />
      </h3>
      <p className="paid-reason" data-paid-reason>
        {PAID_REASON_FEATURED}
      </p>
      <p className="place-meta">
        {offer.placeName}
        {offer.villageNameAr ? ` · ${offer.villageNameAr}` : ''}
      </p>
      {offer.details && <p className="offer-details">{offer.details}</p>}
      {offer.priceAfter !== null && offer.priceBefore !== null && (
        <p className="offer-price">
          <strong>{money(offer.priceAfter)} جنيهًا</strong>
          <s>{money(offer.priceBefore)} جنيهًا</s>
        </p>
      )}
      <p className="note">{fill(t('home.offers.ends'), { date: ends })}</p>
      <div className="card-actions">
        <a className="btn btn-brand" href={offer.href}>
          {t('home.offers.book')}
        </a>
      </div>
    </article>
  );
}

/** «عروض سارية»: dated offers from labelled facilities. No dated offer running today means no section at all. */
export function HomeOffers({ offers, texts }: { offers: OfferCard[]; texts?: SiteTexts }) {
  const t = textReader(texts ?? {});
  if (!offers.length) return null;
  return (
    <Section id="offers" labelledBy="offers-title">
      <SectionHeader eyebrow={t('home.offers.eyebrow')} title={t('home.offers.title')} sub={t('home.offers.sub')} titleId="offers-title" />
      <div className="offer-list">
        {offers.map((offer) => (
          <OfferCardView key={offer.id} offer={offer} texts={texts} />
        ))}
      </div>
    </Section>
  );
}

export function HomeSteps({ steps, texts }: { steps: string[]; texts?: SiteTexts }) {
  const t = textReader(texts ?? {});
  const items = steps.filter(Boolean);
  if (!items.length) return null;
  return (
    <Section id="steps" labelledBy="steps-title">
      <SectionHeader eyebrow={t('home.steps.eyebrow')} title={t('home.steps.title')} titleId="steps-title" />
      <ol className="step-list">
        {items.map((step, index) => (
          <li key={step}>
            <span className="step-n" aria-hidden="true">
              {['١', '٢', '٣', '٤', '٥'][index] ?? index + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
    </Section>
  );
}

/**
 * «عندك حجز؟»: the line under the subline. The owner words it in the panel, and this is the approved wording it falls
 * back to when he clears the field or the settings cannot be read. Same text as the API's default for the section.
 */
export const DEFAULT_TURN_HINT =
  'الرقم والرمز تجدهما في صفحة تأكيد الحجز التي تظهر بعد إتمام الحجز، ورقم الحجز يبدأ بـ MTB-. ورمز الإدارة يثبت أن الحجز لك، فلا يكفي الرقم وحده لفتح حجز شخص آخر.';

/** «عندك حجز؟»: the strip itself is a client component because it asks the API for the queue position. */
export function HomeWidget({ section }: { section: HomepageSection }) {
  return (
    <HomeQueueWidget
      titleAr={section.titleAr ?? 'عندك حجز؟'}
      sublineAr={section.sublineAr ?? 'اكتب رقم الحجز ورمز الإدارة، وشوف ترتيبك في قائمة اليوم والوقت المتوقع لدورك.'}
      hintAr={section.hintAr ?? DEFAULT_TURN_HINT}
      buttonAr={section.buttonAr ?? 'اعرض الدور'}
    />
  );
}

export function HomePartner({ section, texts }: { section: HomepageSection; texts?: SiteTexts }) {
  const t = textReader(texts ?? {});
  return (
    <Section id="partner" labelledBy="partner-title">
      <div className="partner-strip">
        <h2 id="partner-title">{section.titleAr ?? t('home.partner.title')}</h2>
        <p>{section.sublineAr ?? 'التسجيل مجاني. تراجع الإدارة كل طلب قبل النشر، وتُدار المواعيد والحجوزات من شاشة موظفين واحدة.'}</p>
        <a className="btn btn-accent" href={section.href ?? '/register-clinic'}>
          {section.buttonAr ?? 'تقديم طلب'}
        </a>
      </div>
    </Section>
  );
}

/**
 * «تحدي الشهر»: one figure the platform counted, against the goal the owner set, drawn as a bar.
 *
 * The bar is a native <progress>, so a screen reader reads the same number a visitor sees and the fill needs no style
 * attribute. Everything on it comes from the payload: the count is the platform's, the goal and the words are his, and
 * when there is nothing true to draw the API sends null and the section does not exist.
 */
/**
 * The counter speaks only when it has something true to say. Below this many counted units the figure is mostly test
 * data, and a small number on the front page reads worse than no number at all. Nothing is deleted and nothing in the
 * database changes: the section simply does not render until the count is real. 20 is the floor the owner picked on
 * 29 December 2026.
 */
const CHALLENGE_MIN_VISIBLE = 20;

export function HomeChallenge({ challenge, texts }: { challenge: HomepagePayload['challenge']; texts?: SiteTexts }) {
  const t = textReader(texts ?? {});
  if (!challenge) return null;
  if (challenge.value < CHALLENGE_MIN_VISIBLE) return null;
  const n = (value: number) => value.toLocaleString('ar-EG');
  const vars = {
    value: n(challenge.value),
    target: n(challenge.target),
    remaining: n(challenge.remaining),
    percent: n(challenge.percent),
    unit: challenge.unitAr,
  };
  return (
    <Section className="home-challenge" id="challenge" labelledBy="home-challenge-title">
      <div className="challenge-card">
        <h2 id="home-challenge-title">{challenge.titleAr}</h2>
        <p className="challenge-figure">{fill(t('home.challenge.progress'), vars)}</p>
        <progress className="challenge-bar" value={Math.min(challenge.value, challenge.target)} max={challenge.target}>
          {vars.percent}%
        </progress>
        {challenge.reached && <p className="challenge-done">{t('home.challenge.done')}</p>}
        {challenge.sublineAr && <p className="note">{fill(challenge.sublineAr, vars)}</p>}
        {challenge.buttonAr && challenge.href && (
          <a className="btn btn-accent" href={challenge.href}>
            {challenge.buttonAr}
          </a>
        )}
      </div>
    </Section>
  );
}

export function HomeFaq({ faqs, limit, texts }: { faqs: HomepagePayload['faqs']; limit: number; texts?: SiteTexts }) {
  const t = textReader(texts ?? {});
  const items = faqs.slice(0, Math.max(1, limit));
  if (!items.length) return null;
  return (
    <Section id="faq" labelledBy="faq-title">
      <SectionHeader eyebrow={t('home.faq.eyebrow')} title={t('home.faq.title')} titleId="faq-title" />
      <div className="faq">
        {items.map((item) => (
          <details key={item.q}>
            <summary>{item.q}</summary>
            <p>{item.a}</p>
          </details>
        ))}
      </div>
    </Section>
  );
}

/** The banner the owner runs in the one paid space on the page. Nothing paid shows without its label on it. */
export function HomeBanner({ ad }: { ad: PublicAd | null }) {
  if (!ad) return null;
  return (
    <Section plain className="ad-landing">
      <AdBanner ad={ad} space="home" />
    </Section>
  );
}

/**
 * «الأفضل» and what customers said, above the categories.
 *
 * The entries are the owner's own words — «أفضل منتج»، «أفضل خدمة»، «أفضل عيادة»، anything he types — and the platform
 * does not decide what a "best" is. A paid entry says so on its face; a comment is only here because he confirmed it.
 */
export function HomeBest({
  blocks,
  texts,
}: {
  texts?: SiteTexts;
  blocks: {
    highlights: Array<{
      id: string;
      titleAr: string;
      bodyAr: string | null;
      imageUrl: string | null;
      linkUrl: string | null;
      paidLabelAr: string | null;
    }>;
    testimonials: Array<{ id: string; nameAr: string; quoteAr: string; sourceAr: string | null; rating: number | null }>;
  };
}) {
  const t = textReader(texts ?? {});
  const { highlights, testimonials } = blocks;
  if (!highlights.length && !testimonials.length) return null;
  return (
    <Section id="home-best" labelledBy="home-best-title">
      <SectionHeader eyebrow={t('home.best.eyebrow')} title={t('home.best.title')} titleId="home-best-title" />
      {highlights.length > 0 && (
        <div className="best-grid">
          {highlights.map((item) => {
            const inner = (
              <>
                {item.imageUrl && <img className="best-photo" src={item.imageUrl} alt="" loading="lazy" />}
                <strong className="best-title">{item.titleAr}</strong>
                {item.bodyAr && <span className="best-body">{item.bodyAr}</span>}
                {item.paidLabelAr && <span className="paid-mark">{item.paidLabelAr}</span>}
              </>
            );
            return item.linkUrl ? (
              <a className="best-card" key={item.id} href={item.linkUrl} data-best-item={item.id}>
                {inner}
              </a>
            ) : (
              <article className="best-card" key={item.id} data-best-item={item.id}>
                {inner}
              </article>
            );
          })}
        </div>
      )}
      {testimonials.length > 0 && (
        <div className="testimonial-strip">
          {testimonials.map((said) => (
            <figure className="testimonial" key={said.id} data-testimonial={said.id}>
              <blockquote>{said.quoteAr}</blockquote>
              <figcaption>
                <strong>{said.nameAr}</strong>
                {said.sourceAr && <span> · {said.sourceAr}</span>}
                {said.rating ? (
                  <span className="testimonial-rating" aria-label={fill(t('home.best.rating'), { rating: String(said.rating) })}>
                    {'★'.repeat(said.rating)}
                  </span>
                ) : null}
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </Section>
  );
}

/**
 * «المتميزين»: the places the owner put at the top, in his order.
 *
 * Every card carries «مميز» because a place is only here when he marked it, and the ranking note in the footer says the
 * same thing in words. A place he never marked never appears, so nothing looks paid that is not.
 */
export function HomeFeatured({ featured, texts }: { featured: HomepagePayload['featured']; texts?: SiteTexts }) {
  const t = textReader(texts ?? {});
  if (!featured.length) return null;
  return (
    <Section id="featured" labelledBy="featured-title">
      <SectionHeader
        eyebrow={t('home.featured.eyebrow')}
        title={t('home.featured.title')}
        action={{ label: t('home.featured.more'), href: '/directory' }}
        titleId="featured-title"
      />
      <div className="featured-strip">
        {featured.map((place) => (
          <a className="featured-card" key={place.id} href={place.href} data-featured={place.id}>
            {place.labelAr && <span className="paid-mark">{place.labelAr}</span>}
            <strong className="featured-name">
              <PlaceName name={place.nameAr} />
            </strong>
            <span className="featured-meta">{[place.specialtyAr, place.villageNameAr].filter(Boolean).join(' · ')}</span>
            {/* The strip is bought, and the card says so under the name instead of leaving it to a footer. */}
            {place.labelAr && (
              <span className="paid-reason" data-paid-reason>
                {PAID_REASON_FEATURED}
              </span>
            )}
          </a>
        ))}
      </div>
    </Section>
  );
}
