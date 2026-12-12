import type { Metadata } from 'next';
import HomeFlow from './_components/HomeFlow';
import type { FlowService } from './_components/HomeFlow';
import BrandLockup, { BRAND_HERO_LINE, BRAND_LINE } from './_components/BrandLockup';
import SiteFooter from './_components/SiteFooter';
import { homeMetadata, jsonLdScript, siteJsonLd } from './_lib/seo';
import { getSiteContact } from './_lib/site-contact';
import { ANDROID_APK_URL } from './_lib/site';
import { listTodaySlots } from './_lib/today';
import { apiBase } from './_lib/api-base';
import { bookingState } from './_lib/facility';
import AdBanner from './_components/AdBanner';
import { getFeatures } from './_lib/features';
import { getAd } from './_lib/ads';

/** «3:30 م» in Cairo's own clock, for the times the clinics publish. */
const slotTime = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit' });

const faqs = [
  { q: 'هل محتاج أعمل حساب؟', a: 'لا. البحث والحجز بدون حساب، وكل اللي محتاجه اسمك ورقم موبايلك. بعد الحجز بتاخد رقم حجز ورمز تتابع بيه.' },
  { q: 'الحجز بيتأكد فورًا؟', a: 'في المواعيد المباشرة آه. في طلبات الحجز المنشأة هي اللي بتأكد، وحالة الحجز بتظهر لك.' },
  { q: 'التطبيق متاح فين؟', a: 'تطبيق أندرويد متاح للتنزيل من الصفحة دي، وعلى آيفون تقدر تثبّت الموقع على الشاشة الرئيسية من سفاري. الاتنين بيشتغلوا على نفس الحجوزات.' },
  { q: 'بياناتي بتتحفظ إزاي؟', a: 'بنجمع الحد الأدنى اللازم للحجز (الاسم والموبايل)، ومش بنعرض بياناتك لأي حد غير المنشأة اللي حجزت عندها.' },
];

// Reads PUBLIC_DIRECTORY_ENABLED per request so the directory link follows the server's setting without a rebuild.
export const dynamic = 'force-dynamic';

const directoryOn = process.env.PUBLIC_DIRECTORY_ENABLED === 'true';

/** The home page carries the site's own name, description, canonical link and share card. */
export function generateMetadata(): Metadata { return homeMetadata(); }

type ApiService = {
  id: string; bookingMode: string; nextSlotAt?: string | null;
  medicalService: { nameAr: string; category: string };
  branch: { name: string; phone: string | null; village: { nameAr: string }; organization: { name: string } };
};

/** The last moment that still counts as "tomorrow" in Cairo, so "النهاردة وبكرة" means the same thing to everyone. */
function endOfTomorrow(): number {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const noon = new Date(`${today}T12:00:00+02:00`).getTime();
  return noon + 2 * 86400000 - 12 * 3600000; // noon tomorrow + 12h = midnight at the end of tomorrow
}

/**
 * Only the services with a real slot in the next two days make it onto the home page: a card that says "احجز" and
 * then shows no time is worse than not showing the card at all.
 */
async function getFlowServices(): Promise<{ services: FlowService[]; total: number }> {
  try {
    const response = await fetch(`${apiBase}/directory/services`, { cache: 'no-store' });
    if (!response.ok) return { services: [], total: 0 };
    const data = (await response.json()) as { items: ApiService[] };
    const items = data.items ?? [];
    const cutoff = endOfTomorrow();
    const soon = items.filter((item) => {
      const state = bookingState(item);
      if (state === 'REQUEST') return true;
      if (state !== 'BOOKABLE' || !item.nextSlotAt) return false;
      return new Date(item.nextSlotAt).getTime() <= cutoff;
    }).sort((a, b) => (a.nextSlotAt ?? '').localeCompare(b.nextSlotAt ?? ''));
    return {
      total: items.length,
      services: soon.map((item) => {
        const state = bookingState(item);
        return {
          id: item.id,
          name: item.medicalService.nameAr,
          org: item.branch.organization.name,
          branch: item.branch.name,
          village: item.branch.village.nameAr,
          nextSlotAt: item.nextSlotAt ?? null,
          state: state === 'BOOKABLE' ? 'BOOKABLE' : state === 'REQUEST' ? 'REQUEST' : 'NO_SLOTS',
          phone: item.branch.phone,
        } satisfies FlowService;
      }),
    };
  } catch { return { services: [], total: 0 }; }
}

export default async function HomePage() {
  const [contact, todaySlots, { services, total }] = await Promise.all([getSiteContact(), listTodaySlots(6), getFlowServices()]);
  // The banner is only asked for when the owner's switch is on, so with it off this page makes no extra request.
  const features = await getFeatures();
  const homeAd = features.ADS_HOME_BANNER ? await getAd('HOME_BANNER') : null;
  return (
    <main className="shell">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(siteJsonLd()) }} />
      <header className="topbar">
        <a href="/" className="brand-home" aria-label="ميعاد"><BrandLockup compact /></a>
        <nav className="top-links">{directoryOn && <a href="/directory">دليل الأماكن</a>}<a href="/manage-booking">إدارة الحجز</a></nav>
      </header>

      <section className="flow-hero">
        <div className="flow-hero-inner">
          <p className="flow-kicker">{BRAND_LINE}</p>
          <p className="flow-tagline">{BRAND_HERO_LINE}</p>
        </div>
        <HomeFlow services={services} totalServices={total} />
      </section>
      {homeAd && <section className="landing ad-landing"><AdBanner ad={homeAd} space="home" /></section>}
      {/* Real availability, not a promise: these times come from the clinics' own schedules and disappear as they fill. */}
      {todaySlots.length > 0 && <section className="landing today-strip" aria-labelledby="today-title">
        <div className="section-heading"><h2 id="today-title">أقرب ميعاد النهاردة</h2><span>مواعيد متاحة للحجز دلوقتي</span></div>
        <div className="cards today-cards">{todaySlots.map((s) => <a className="category today-card" key={s.slotId} href={`/book?service=${s.serviceId}&mode=DIRECT`}>
          <strong className="today-time">{slotTime.format(new Date(s.startsAt))}</strong>
          <h3>{s.serviceName}{s.doctor ? ` · د. ${s.doctor}` : ''}</h3>
          <p>{s.organizationName} · {s.branchName} · {s.villageNameAr}</p>
        </a>)}</div>
        <p className="note">المواعيد دي من جدول المكان نفسه، وبتتشال أول ما حد يحجزها. <a href="/directory?open=1">شوف الأماكن المفتوحة دلوقتي</a></p>
      </section>}

      <section className="landing app-cta" aria-labelledby="app-title">
        <div className="section-heading"><h2 id="app-title">ميعاد على موبايلك</h2></div>
        <p>نفس الخدمة على موبايلك: بحث وحجز ومتابعة الحجوزات، وشاشة مخصصة للموظفين. تطبيق أندرويد متاح للتنزيل دلوقتي، والموقع نفسه بيتثبّت على شاشتك الرئيسية من المتصفح.</p>
        <div className="cta-row">
          <a className="btn btn-accent" href={ANDROID_APK_URL} rel="nofollow">نزّل تطبيق أندرويد</a>
          <a className="btn btn-ghost" href="/search">ابدأ بالبحث من الموقع</a>
        </div>
        <p className="note">على آيفون: افتح الموقع من سفاري، وبعدين «مشاركة» ← «إضافة إلى الشاشة الرئيسية». التنزيل مباشر من غير متجر ومن غير رسوم.</p>
      </section>

      <section className="landing" aria-labelledby="why-title">
        <div className="section-heading"><h2 id="why-title">ليه ميعاد؟</h2></div>
        <div className="cards two">
          <article className="category"><h3>بدون حساب</h3><p>ابحث واحجز برقم موبايلك بس، ومفيش رسوم على المريض.</p></article>
          <article className="category"><h3>من مطوبس لأهل مطوبس</h3><p>عيادات ومعامل المدينة والقرى، بمواعيد بتتحدث من العيادة نفسها.</p></article>
        </div>
      </section>

      <section className="landing" aria-labelledby="faq-title">
        <div className="section-heading"><h2 id="faq-title">أسئلة شائعة</h2></div>
        <div className="faq">{faqs.map((f) => <details key={f.q}><summary>{f.q}</summary><p>{f.a}</p></details>)}</div>
      </section>
      <SiteFooter contact={contact} />
    </main>
  );
}
