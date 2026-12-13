import AdBanner from './AdBanner';
import HomeQueueWidget from './HomeQueueWidget';
import type { PublicAd } from '../_lib/ads';
import type { HomepagePayload, HomepageSection, OfferCard, OpenNowCard } from '../_lib/homepage';
import { KIND_AR } from '../_lib/kinds';
import { phoneLocal, phoneTel, phoneWa } from '../_lib/clinic';

/**
 * The home page's sections, one component each, drawn in the order the owner arranged in the panel.
 *
 * Two rules hold across all of them. A section with nothing true to show returns null rather than an empty box, so the
 * page never looks broken on a quiet day. And no section invents a figure, a time or a price: every number comes from
 * the payload the API counted a moment ago.
 */

const kindLabel = (kind: string) => KIND_AR[kind as keyof typeof KIND_AR] ?? '';

/** «١٠:٠٠ م» already carries its own suffix from the API; the card shows it exactly as it arrived. */
export function HomeStats({ stats, trustLine }: { stats: HomepagePayload['stats']; trustLine: string }) {
  const tiles = [
    { value: stats.places, label: 'مكانًا في الدليل' },
    { value: stats.villages, label: 'قرية ومنطقة' },
    { value: stats.phones, label: 'برقم هاتف منشور' },
  ].filter((tile) => tile.value > 0);
  if (!tiles.length) return null;
  return <section className="landing home-stats" aria-labelledby="home-stats-title">
    <h2 id="home-stats-title" className="sr-only">أرقام الدليل</h2>
    <ul className="stat-strip">
      {tiles.map((tile) => <li key={tile.label} className="stat-tile">
        <strong>{tile.value.toLocaleString('ar-EG')}</strong>
        <span>{tile.label}</span>
      </li>)}
    </ul>
    <p className="note">{trustLine}</p>
    {stats.bookingsThisMonth !== null && <p className="note">
      {stats.bookingsThisMonth.toLocaleString('ar-EG')} حجزًا مؤكدًا هذا الشهر. الرقم يُعرض بعد أن يتجاوز {stats.minBookings.toLocaleString('ar-EG')} حجوزات، ولا يُعرض أصغر من ذلك.
    </p>}
  </section>;
}

export function HomeSpecialties({ specialities }: { specialities: HomepagePayload['specialities'] }) {
  if (!specialities.length) return null;
  return <section className="landing" id="specialties" aria-labelledby="specialties-title">
    <div className="section-heading">
      <h2 id="specialties-title">التخصصات</h2>
      <a className="more-link" href="/directory">كل التخصصات</a>
    </div>
    <p className="section-sub">اختر التخصص لعرض المنشآت المتاحة فيه داخل مطوبس وقُراها.</p>
    <div className="specialty-grid">
      {specialities.map((speciality) => <a className="specialty-tile" key={speciality.key} href={speciality.href}>
        <span>{speciality.nameAr}</span>
        <small>{speciality.count.toLocaleString('ar-EG')}</small>
      </a>)}
    </div>
  </section>;
}

function OpenNowCardView({ card, mode }: { card: OpenNowCard; mode: 'OPEN' | 'LATER' }) {
  return <article className="place-card">
    <h3>{card.nameAr}</h3>
    <p className="place-meta">{card.specialtyAr}{card.villageNameAr ? ` · ${card.villageNameAr}` : ''}{kindLabel(card.kind) ? ` · ${kindLabel(card.kind)}` : ''}</p>
    <p className="clock-chip">{mode === 'OPEN' ? `يقفل ${card.clock}` : `يفتح ${card.clock}`}</p>
    <div className="card-actions">
      {card.phone && <a className="btn btn-brand" href={phoneTel(card.phone)} dir="ltr">{phoneLocal(card.phone)}</a>}
      <a className="btn btn-ghost" href={`/directory/place/${card.id}`}>التفاصيل</a>
    </div>
  </article>;
}

/**
 * «مفتوح الآن», built on published opening hours and nothing else. The only time on a card is a closing time that the
 * place published; the page never shows an appointment time here, because it only knows those for the few places that
 * take online bookings.
 */
export function HomeOpenNow({ openNow }: { openNow: HomepagePayload['openNow'] }) {
  if (openNow.mode === 'NONE' || !openNow.items.length) return null;
  const open = openNow.mode === 'OPEN';
  return <section className="landing" id="open-now" aria-labelledby="open-now-title">
    <div className="section-heading"><h2 id="open-now-title">{open ? 'مفتوح الآن' : 'تفتح لاحقًا اليوم'}</h2></div>
    <p className="section-sub">{open
      ? `${openNow.publishedHours.toLocaleString('ar-EG')} مكانًا في الدليل مواعيد عملها منشورة عندنا. هذه المفتوح منها الآن.`
      : 'لا يوجد مكان منشور المواعيد مفتوح الآن. هذه أقرب الأماكن التي تفتح.'}</p>
    <div className="place-list">
      {openNow.items.map((card) => <OpenNowCardView key={card.id} card={card} mode={open ? 'OPEN' : 'LATER'} />)}
    </div>
    <p className="note">
      المواعيد من مصادر منشورة. الأماكن التي لم تُنشر مواعيدها لا تظهر هنا. اتصل بالمكان قبل الذهاب.
    </p>
  </section>;
}

function OfferCardView({ offer }: { offer: OfferCard }) {
  const money = (value: number) => value.toLocaleString('ar-EG');
  const ends = new Date(`${offer.endsOn}T00:00:00Z`).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' });
  return <article className="offer-card">
    <span className="paid-mark">مميز</span>
    <h3>{offer.titleAr}</h3>
    <p className="place-meta">{offer.placeName}{offer.villageNameAr ? ` · ${offer.villageNameAr}` : ''}</p>
    {offer.details && <p className="offer-details">{offer.details}</p>}
    {offer.priceAfter !== null && offer.priceBefore !== null && <p className="offer-price">
      <strong>{money(offer.priceAfter)} جنيهًا</strong>
      <s>{money(offer.priceBefore)} جنيهًا</s>
    </p>}
    <p className="note">ينتهي في {ends}</p>
    <div className="card-actions"><a className="btn btn-brand" href={offer.href}>احجز</a></div>
  </article>;
}

/** «عروض سارية»: dated offers from labelled facilities. No dated offer running today means no section at all. */
export function HomeOffers({ offers }: { offers: OfferCard[] }) {
  if (!offers.length) return null;
  return <section className="landing" id="offers" aria-labelledby="offers-title">
    <div className="section-heading"><h2 id="offers-title">عروض سارية</h2></div>
    <p className="section-sub">عروض منشآت معلَّمة، بأسعار وتواريخ انتهاء معلنة.</p>
    <div className="offer-list">{offers.map((offer) => <OfferCardView key={offer.id} offer={offer} />)}</div>
  </section>;
}

export function HomeSteps({ steps }: { steps: string[] }) {
  const items = steps.filter(Boolean);
  if (!items.length) return null;
  return <section className="landing" aria-labelledby="steps-title">
    <div className="section-heading"><h2 id="steps-title">الحجز في ثلاث خطوات</h2></div>
    <ol className="step-list">
      {items.map((step, index) => <li key={step}>
        <span className="step-n" aria-hidden="true">{['١', '٢', '٣', '٤', '٥'][index] ?? index + 1}</span>
        <span>{step}</span>
      </li>)}
    </ol>
  </section>;
}

/** «اعرف دورك»: the card itself is a client component because it asks the API for the queue position. */
export function HomeWidget({ section }: { section: HomepageSection }) {
  return <HomeQueueWidget
    titleAr={section.titleAr ?? 'اعرف دورك'}
    sublineAr={section.sublineAr ?? 'أدخل رقم الحجز ورمز المتابعة لمعرفة ترتيبك في قائمة اليوم والوقت المتوقع لوصول دورك.'}
    buttonAr={section.buttonAr ?? 'اعرض الدور'}
  />;
}

export function HomePartner({ section }: { section: HomepageSection }) {
  return <section className="landing" aria-labelledby="partner-title">
    <div className="partner-strip">
      <h2 id="partner-title">{section.titleAr ?? 'أضف منشأتك إلى الدليل'}</h2>
      <p>{section.sublineAr ?? 'التسجيل مجاني. تراجع الإدارة كل طلب قبل النشر، وتُدار المواعيد والحجوزات من شاشة موظفين واحدة.'}</p>
      <a className="btn btn-accent" href={section.href ?? '/register-clinic'}>{section.buttonAr ?? 'تقديم طلب'}</a>
    </div>
  </section>;
}

export function HomeFaq({ faqs, limit }: { faqs: HomepagePayload['faqs']; limit: number }) {
  const items = faqs.slice(0, Math.max(1, limit));
  if (!items.length) return null;
  return <section className="landing" aria-labelledby="faq-title">
    <div className="section-heading"><h2 id="faq-title">أسئلة شائعة</h2></div>
    <div className="faq">{items.map((item) => <details key={item.q}>
      <summary>{item.q}</summary>
      <p>{item.a}</p>
    </details>)}</div>
  </section>;
}

/** The banner the owner runs in the one paid space on the page. Nothing paid shows without its label on it. */
export function HomeBanner({ ad }: { ad: PublicAd | null }) {
  if (!ad) return null;
  return <section className="landing ad-landing"><AdBanner ad={ad} space="home" /></section>;
}
