'use client';

import SiteHeader from '../../_components/SiteHeader';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiBase } from '../../_lib/api-base';
import { BOOKING_SOURCE, BOOKING_STATUS, CATEGORIES, CHANNEL_AR, KINDS, ORG_STATUS, ORG_TYPES, ROLES, WEEKDAYS } from './labels';
import { filterListings, hoursSummary } from '../../_lib/directory-admin';
import LoginForm from '../../_components/LoginForm';
import FacilityPagePanel from '../../_components/FacilityPagePanel';
import SecurityPanel from '../../_components/SecurityPanel';
import AnnouncementsPanel from '../../_components/AnnouncementsPanel';
import GrowthPanel from '../../_components/GrowthPanel';
import ReviewQueuePanel from '../../_components/ReviewQueuePanel';
import PasswordAction from '../../_components/PasswordAction';
import AdminInboxPanel from '../../_components/AdminInboxPanel';
import SiteContactSettingsPanel from '../../_components/SiteContactSettingsPanel';
import SiteNavSettingsPanel from '../../_components/SiteNavSettingsPanel';
import SiteAppearancePanel from '../../_components/SiteAppearancePanel';
import SiteVisibilityPanel from '../../_components/SiteVisibilityPanel';
import ReportSwitchesPanel from '../../_components/ReportSwitchesPanel';
import PlanSettingsPanel from '../../_components/PlanSettingsPanel';
import PlatformRulesPanel from '../../_components/PlatformRulesPanel';
import SiteTextsPanel from '../../_components/SiteTextsPanel';
import BookingCodesPanel from '../../_components/BookingCodesPanel';
import LegalPublishPanel from '../../_components/LegalPublishPanel';
import PlanStagesPanel from '../../_components/PlanStagesPanel';
import HomepageSettingsPanel from '../../_components/HomepageSettingsPanel';
import type { LoginResult } from '../../_components/LoginForm';
import { ADMIN_RECOVERY } from '../../_components/LoginForm';
import { apiClient, getCsrfToken, setCsrfToken } from '../../_lib/api-client';
import { api, onSessionLost, openPanel, prefetchReads } from './shared';
import { PagesTab } from './tabs/PagesTab';
import { OrgsTab } from './tabs/OrgsTab';
import { ServicesTab } from './tabs/ServicesTab';
import { DoctorsTab } from './tabs/DoctorsTab';
import { SpecialtiesTab } from './tabs/SpecialtiesTab';
import { DiagnosisTagsTab } from './tabs/DiagnosisTagsTab';
import { HomeBlocksTab } from './tabs/HomeBlocksTab';
import { FeaturedTab } from './tabs/FeaturedTab';
import { ListingsTab } from './tabs/ListingsTab';
import { ClaimsTab } from './tabs/ClaimsTab';
import { PlacesTab } from './tabs/PlacesTab';
import { UsersTab } from './tabs/UsersTab';
import { PatientsTab } from './tabs/PatientsTab';
import { PaymentsTab } from './tabs/PaymentsTab';
import { BookingsTab } from './tabs/BookingsTab';
import { AnalyticsTab } from './tabs/AnalyticsTab';
import { AuditTab } from './tabs/AuditTab';
import { ReviewsTab } from './tabs/ReviewsTab';
import { AccountTab } from './tabs/AccountTab';
import { SeoTab } from './tabs/SeoTab';
import { WaitlistTab } from './tabs/WaitlistTab';
import { FollowUpsTab } from './tabs/FollowUpsTab';

/** Every section of the panel, as its own address: /admin/manage#places opens the places section. */
const TAB_KEYS = [
  'site',
  'sitehome',
  'visibility',
  'seo',
  'reports',
  'plans',
  'rules',
  'waitlist',
  'texts',
  'legal',
  'stages',
  'orgs',
  'pages',
  'services',
  'doctors',
  'specialties',
  'diagnosis',
  'listings',
  'claims',
  'places',
  'bookings',
  'bookingcodes',
  'followups',
  'reviews',
  'users',
  'payments',
  'analytics',
  'audit',
  'announcements',
  'inbox',
  'contact',
  'home',
  'blocks',
  'featured',
  'account',
  'security',
  'growth',
  'review',
  'patients',
] as const;

/**
 * The reads each section opens with, as its own component asks for them.
 *
 * Opening the panel used to wait for the session check and only then let the section mount and fetch, so every open
 * paid two waits one after the other. These start in the same tick as the session check, which makes the open one
 * wait, and makes a section opened from a link (#bookings) as quick to fill as the default one. A path a section does
 * not actually read costs nothing but is worth keeping exact: the section's own fetch joins the request in flight.
 */
const SECTION_READS: Record<string, string[]> = {
  plans: ['/manage/plan-settings'],
  rules: ['/manage/rules'],
  waitlist: ['/manage/waitlist/settings', '/manage/waitlist'],
  stages: ['/manage/plan-stages'],
  legal: ['/manage/legal-settings'],
  orgs: ['/manage/organizations', '/manage/places', '/manage/medical-services', '/manage/doctors'],
  pages: ['/manage/organizations'],
  services: ['/manage/medical-services'],
  doctors: ['/manage/doctors', '/manage/organizations', '/manage/specialties'],
  specialties: ['/manage/specialties'],
  blocks: ['/manage/home-blocks'],
  featured: ['/manage/directory-listings'],
  listings: ['/manage/directory-listings', '/manage/organizations'],
  claims: ['/manage/directory-claims?status=PENDING'],
  places: ['/manage/places'],
  bookings: ['/manage/bookings?', '/manage/organizations'],
  bookingcodes: ['/manage/booking-codes'],
  users: ['/manage/users'],
  patients: ['/manage/patient-accounts'],
  payments: ['/manage/payments?days=30'],
  analytics: ['/manage/analytics?days=30'],
  audit: ['/audit-log?limit=25&page=1'],
};

export default function ManagePage() {
  const [authed, setAuthed] = useState(false);
  const [checking, setChecking] = useState(true);
  // Why the panel is back on the login screen, when it was a session that ended rather than a fresh visit.
  const [sessionNote, setSessionNote] = useState('');
  const [tab, setTab] = useState<
    | 'site'
    | 'sitehome'
    | 'visibility'
    | 'seo'
    | 'reports'
    | 'plans'
    | 'rules'
    | 'waitlist'
    | 'texts'
    | 'legal'
    | 'stages'
    | 'orgs'
    | 'pages'
    | 'services'
    | 'doctors'
    | 'specialties'
    | 'diagnosis'
    | 'listings'
    | 'claims'
    | 'places'
    | 'bookings'
    | 'bookingcodes'
    | 'followups'
    | 'reviews'
    | 'users'
    | 'patients'
    | 'payments'
    | 'analytics'
    | 'audit'
    | 'announcements'
    | 'inbox'
    | 'contact'
    | 'home'
    | 'blocks'
    | 'featured'
    | 'account'
    | 'security'
    | 'growth'
    | 'review'
  >('orgs');
  const [secAlert, setSecAlert] = useState<{ count: number; first: string } | null>(null);
  const [inboxAlert, setInboxAlert] = useState<{ count: number; who: string } | null>(null);
  const [msg, setMsg] = useState('');
  // The panel's own element. Choosing a section brings what it opened into view: on a phone the row of sections is
  // taller than the screen, and a press that changes a panel nobody can see reads as a press that did nothing.
  const panelRef = useRef<HTMLDivElement | null>(null);
  const selectTab = (k: typeof tab) => {
    setTab(k);
    setMsg('');
  };
  // Leaving the panel. The session ends on the server first - the API revokes the token and clears both cookies - so
  // the browser has nothing left to present on a refresh. The replace() then throws this page out of history: the back
  // button lands on whatever came before the panel, never on the signed-in screen.
  async function logout() {
    setMsg('');
    const r = await api('/logout', 'DELETE').catch(() => null);
    if (!r || (!r.ok && r.status !== 401)) {
      setMsg('مقدرتش أسجل الخروج. اتأكد من الاتصال وجرب تاني.');
      return;
    }
    setCsrfToken('');
    setAuthed(false);
    window.location.replace('/admin/manage');
  }
  // After the panel for the chosen section has been committed, put it at the top and put the page back at its left
  // edge. It runs on the committed DOM rather than inside the click, because the click also focuses the link and the
  // browser scrolls that focus into view on both axes - which on a phone left the page 45px sideways, panel clipped.
  const firstPanelRun = useRef(true);
  useEffect(() => {
    if (firstPanelRun.current) {
      firstPanelRun.current = false;
      return;
    }
    // Put the panel at the top, and keep putting it there while its data arrives. A section that loads its rows after
    // it is drawn is only a few hundred pixels tall at that moment, so the scroll is clamped and the page never moves
    // again once the rows land - the panel then sits most of a screen down. Watching the panel's own height covers
    // that, and any input from him cancels it so the page never fights his finger.
    let pending = true;
    const put = () => {
      const panel = panelRef.current;
      if (!panel) return;
      const top = panel.getBoundingClientRect().top + window.scrollY - 8;
      window.scrollTo({ top, left: 0, behavior: 'auto' });
      document.documentElement.scrollLeft = 0;
      document.body.scrollLeft = 0;
    };
    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            if (pending) put();
          });
    const stop = () => {
      pending = false;
      observer?.disconnect();
      window.clearTimeout(timer);
      window.removeEventListener('wheel', stop);
      window.removeEventListener('touchstart', stop);
      window.removeEventListener('keydown', stop);
    };
    put();
    const panel = panelRef.current;
    if (panel) observer?.observe(panel);
    const timer = window.setTimeout(stop, 4000);
    window.addEventListener('wheel', stop, { passive: true });
    window.addEventListener('touchstart', stop, { passive: true });
    window.addEventListener('keydown', stop);
    return stop;
  }, [tab]);

  // The address names the section, so every section can be linked, bookmarked and reloaded, and the panel opens on it.
  useEffect(() => {
    const fromHash = () => {
      const key = window.location.hash.replace(/^#/, '');
      if (key === 'password') {
        setTab('account');
        return;
      }
      if (TAB_KEYS.includes(key as typeof tab)) setTab(key as typeof tab);
    };
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
  }, []);
  // The two banners above the panel: a security alert that is running, and messages that came in through /contact or
  // /partner and have to be answered. Both are asked beside the session check rather than after it, and then every
  // minute the panel stays open: no email, no push service, nothing to buy. Neither is ever why the panel waits.
  const loadAlerts = useCallback(async () => {
    const [s, i] = await Promise.all([api('/security/status'), api('/manage/inbox/unread')]);
    if (s.ok) {
      const tripped = (s.data as { tripped?: Array<{ title: string }> }).tripped ?? [];
      setSecAlert(tripped.length ? { count: tripped.length, first: tripped[0].title } : null);
    }
    if (i.ok) {
      const data = i.data as { new?: number; latest?: { name?: string; kind?: string } | null };
      setInboxAlert(data.new ? { count: data.new, who: data.latest?.name ?? '' } : null);
    }
  }, []);
  useEffect(() => {
    if (!authed) return;
    void loadAlerts();
    const timer = setInterval(() => {
      void loadAlerts();
    }, 60_000);
    return () => clearInterval(timer);
  }, [authed, loadAlerts]);

  // Opening the panel: one request carries the session, the two banners above it, and the rows of the section he lands
  // on, because seven requests on this instance cost most of a second more than one. A section opened from a link
  // starts its own reads beside it. If the answer does not come, the panel opens the old way rather than not at all:
  // the session check, then the section's own reads, which is what every other path here already does.
  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.hash === '#password') setTab('account');
    const section = window.location.hash.replace(/^#/, '') || 'orgs';
    const opening = openPanel('manage');
    if (section !== 'orgs') prefetchReads(SECTION_READS[section] ?? []);
    void (async () => {
      const r = await opening;
      if (r.ok && r.data?.health) {
        setCsrfToken(r.data.health.csrfToken ?? '');
        const tripped = (r.data.alerts?.security as { tripped?: Array<{ title: string }> } | undefined)?.tripped ?? [];
        setSecAlert(tripped.length ? { count: tripped.length, first: tripped[0].title } : null);
        const inbox = r.data.alerts?.inbox as { new?: number; latest?: { name?: string } | null } | undefined;
        setInboxAlert(inbox?.new ? { count: inbox.new, who: inbox.latest?.name ?? '' } : null);
        setAuthed(true);
        setChecking(false);
        return;
      }
      void loadAlerts();
      const h = await api('/health');
      if (h.ok) {
        setCsrfToken((h.data as { csrfToken?: string | null }).csrfToken ?? '');
        setAuthed(true);
      }
      setChecking(false);
    })();
  }, [loadAlerts]);

  // A read that comes back 401 means the session behind this screen is gone: the panel goes back to the login form
  // with the reason, instead of leaving the sections to render empty lists that look like zeros.
  useEffect(() => {
    onSessionLost(() => {
      setAuthed(false);
      setSessionNote('انتهت جلستك. ادخل تاني عشان تكمل.');
    });
  }, []);

  async function login(email: string, password: string): Promise<LoginResult> {
    let r: Awaited<ReturnType<typeof api>>;
    try {
      r = await api('/login', 'POST', { email, password });
    } catch {
      return { ok: false, status: 0, networkError: true };
    }
    if (!r.ok) return { ok: false, status: r.status };
    // Password accepted, second factor required: hand the challenge back to the form, which asks for the code.
    const challenge = (r.data as { challenge?: string }).challenge;
    if ((r.data as { totpRequired?: boolean }).totpRequired && challenge) return { ok: false, status: r.status, totpChallenge: challenge };
    setCsrfToken((r.data as { csrfToken?: string }).csrfToken ?? '');
    setAuthed(true);
    return { ok: true, status: r.status };
  }
  async function loginTotp(challenge: string, code: string): Promise<LoginResult> {
    let r: Awaited<ReturnType<typeof api>>;
    try {
      r = await api('/login/totp', 'POST', { challenge, code });
    } catch {
      return { ok: false, status: 0, networkError: true };
    }
    if (!r.ok) return { ok: false, status: r.status };
    setCsrfToken((r.data as { csrfToken?: string }).csrfToken ?? '');
    setAuthed(true);
    return { ok: true, status: r.status };
  }
  if (checking)
    return (
      <main className="shell manage-page">
        <p className="manage-message">جاري التحميل...</p>
      </main>
    );
  if (!authed)
    return (
      <main className="shell manage-page">
        <SiteHeader nav="none" cta={false} />
        {sessionNote && (
          <p className="manage-message" role="alert">
            {sessionNote}
          </p>
        )}
        <LoginForm
          title="دخول الإدارة"
          idLabel="البريد الإلكتروني"
          idKind="email"
          submit={login}
          submitTotp={loginTotp}
          checking={checking}
          recovery={ADMIN_RECOVERY}
        />
      </main>
    );
  const GROUPS: { title: string; tabs: [typeof tab, string][] }[] = [
    {
      title: 'تحكم الموقع',
      tabs: [
        ['site', 'الشكل والهوية'],
        ['sitehome', 'النصوص والأقسام'],
        ['visibility', 'الظهور'],
        ['seo', 'ظهورك على جوجل'],
        ['reports', 'تقارير المؤسسة'],
        ['plans', 'خطط العيادة والتجربة'],
        ['rules', 'قواعد المنصة'],
        ['waitlist', 'قايمة الانتظار'],
        ['texts', 'النصوص'],
        ['legal', 'صفحات القانون'],
        ['stages', 'المراحل والميزات'],
      ],
    },
    {
      title: 'الصفحة الرئيسية',
      tabs: [
        ['home', 'الرئيسية'],
        ['blocks', 'الأفضل وآراء العملاء'],
        ['featured', 'المتميزين'],
      ],
    },
    {
      title: 'المنشآت والخدمات',
      tabs: [
        ['orgs', 'المنشآت والفروع'],
        ['pages', 'صفحات المنشآت'],
        ['services', 'الخدمات'],
        ['doctors', 'الأطباء'],
        ['specialties', 'التخصصات'],
        ['diagnosis', 'وسوم التشخيص'],
      ],
    },
    {
      title: 'الأماكن',
      tabs: [
        ['listings', 'الأماكن'],
        ['claims', 'طلبات استلام الصفحات'],
        ['review', 'طلبات تعديل المنشآت'],
        ['places', 'القرى والمراكز'],
      ],
    },
    {
      title: 'الحجوزات والناس والمدفوعات',
      tabs: [
        ['bookings', 'الحجوزات'],
        ['bookingcodes', 'كود واتساب للحجز'],
        ['followups', 'متابعة المرضى'],
        ['reviews', 'تقييمات المرضى'],
        ['inbox', 'الرسائل والطلبات'],
        ['users', 'المستخدمين'],
        ['patients', 'حسابات المرضى'],
        ['payments', 'المدفوعات'],
      ],
    },
    {
      title: 'التقارير والإعلانات والأمان وحسابي',
      tabs: [
        ['analytics', 'الزيارات'],
        ['audit', 'سجل الإدارة'],
        ['growth', 'المفاتيح والمساحات'],
        ['announcements', 'الإعلانات'],
        ['contact', 'التواصل والناف بار'],
        ['security', 'الأمان والتنبيهات'],
        ['account', 'حسابي وكلمة المرور'],
      ],
    },
  ];
  return (
    <main className="shell manage-page">
      <SiteHeader extra={[{ href: '/admin', label: 'مراجعة التوثيق' }]} nav="none" cta={false} />
      <section className="results-head page-head">
        {/* Leaving, where he lands rather than where he has to hunt for it: the first row under the header, before the
          sections. The staff pages keep theirs in their own tab row; this one is here because the panel has 29 sections
          and no single row that is always on screen. */}
        <p
          className="admin-session-row"
          style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 10, margin: '0 0 10px' }}
        >
          <span className="note">داخل لوحة الإدارة</span>
          <button
            type="button"
            className="danger-button"
            style={{ marginTop: 0 }}
            aria-label="خروج من لوحة الإدارة"
            onClick={() => void logout()}
          >
            خروج
          </button>
        </p>
        <nav className="admin-tabs" aria-label="أقسام لوحة التحكم">
          {GROUPS.map((g) => (
            <div className="admin-tab-group" key={g.title}>
              <h3>{g.title}</h3>
              <div className="admin-tab-row">
                {g.tabs.map(([k, l]) => (
                  <a
                    key={k}
                    href={`#${k}`}
                    className={`admin-tab${tab === k ? ' active' : ''}`}
                    aria-current={tab === k ? 'page' : undefined}
                    data-admin-tab={k}
                    onClick={(e) => {
                      e.preventDefault();
                      window.history.replaceState(null, '', `#${k}`);
                      selectTab(k);
                    }}
                  >
                    {l}
                  </a>
                ))}
              </div>
            </div>
          ))}
        </nav>
        {secAlert && (
          <p role="alert" className="manage-message admin-msg" style={{ borderColor: '#a83232', background: '#fdeaea', fontWeight: 700 }}>
            فيه تنبيه أمني شغال دلوقتي ({secAlert.first}). افتح تبويب «الأمان والتنبيهات» للتفاصيل.
            <button type="button" style={{ marginInlineStart: 8 }} onClick={() => setTab('security')}>
              افتح
            </button>
          </p>
        )}
        {inboxAlert && (
          <p role="status" className="manage-message admin-msg" style={{ borderColor: '#0f6b4f', background: '#eef7f5', fontWeight: 700 }}>
            وصلتك {inboxAlert.count} رسالة جديدة{inboxAlert.who ? `، آخرها من ${inboxAlert.who}` : ''}.
            <button type="button" style={{ marginInlineStart: 8 }} onClick={() => setTab('inbox')}>
              افتح الرسائل
            </button>
          </p>
        )}
        {msg && (
          <p className="manage-message admin-msg" role="status">
            {msg}
          </p>
        )}
        <div ref={panelRef} id="admin-panel" tabIndex={-1}>
          {tab === 'orgs' && <OrgsTab setMsg={setMsg} />}
          {tab === 'pages' && <PagesTab setMsg={setMsg} />}
          {tab === 'services' && <ServicesTab setMsg={setMsg} />}
          {tab === 'doctors' && <DoctorsTab setMsg={setMsg} />}
          {tab === 'specialties' && <SpecialtiesTab setMsg={setMsg} />}
          {tab === 'diagnosis' && <DiagnosisTagsTab setMsg={setMsg} />}
          {tab === 'blocks' && <HomeBlocksTab setMsg={setMsg} />}
          {tab === 'featured' && <FeaturedTab setMsg={setMsg} />}
          {tab === 'listings' && <ListingsTab setMsg={setMsg} />}
          {tab === 'claims' && <ClaimsTab setMsg={setMsg} />}
          {tab === 'places' && <PlacesTab setMsg={setMsg} />}
          {tab === 'bookings' && <BookingsTab setMsg={setMsg} />}
          {tab === 'bookingcodes' && <BookingCodesPanel call={(path, method, body) => api(path, method, body)} />}
          {tab === 'followups' && <FollowUpsTab setMsg={setMsg} />}
          {tab === 'users' && <UsersTab setMsg={setMsg} />}
          {tab === 'patients' && <PatientsTab setMsg={setMsg} />}
          {tab === 'payments' && <PaymentsTab setMsg={setMsg} />}
          {tab === 'analytics' && <AnalyticsTab setMsg={setMsg} />}
          {tab === 'reviews' && <ReviewsTab setMsg={setMsg} />}
          {tab === 'audit' && <AuditTab />}
          {tab === 'announcements' && <AnnouncementsPanel call={(path, method, body) => api(path, method, body)} />}
          {tab === 'growth' && <GrowthPanel call={(path, method, body) => api(path, method, body)} />}
          {tab === 'review' && <ReviewQueuePanel call={(path, method, body) => api(path, method, body)} />}
          {tab === 'inbox' && <AdminInboxPanel call={(path, method, body) => api(path, method, body)} />}
          {tab === 'site' && <SiteAppearancePanel call={(path, method, body) => api(path, method, body)} />}
          {tab === 'visibility' && <SiteVisibilityPanel call={(path, method, body) => api(path, method, body)} />}
          {tab === 'seo' && <SeoTab setMsg={setMsg} />}
          {tab === 'reports' && <ReportSwitchesPanel call={(path, method, body) => api(path, method, body)} />}
          {tab === 'plans' && <PlanSettingsPanel call={(path, method, body) => api(path, method, body)} />}
          {tab === 'rules' && <PlatformRulesPanel call={(path, method, body) => api(path, method, body)} />}
          {tab === 'waitlist' && (
            <WaitlistTab
              call={async (path, method, body) => {
                const r = await api(path, method, body);
                return { ok: r.ok, data: r.data as Record<string, unknown> };
              }}
            />
          )}
          {tab === 'texts' && <SiteTextsPanel call={(path, method, body) => api(path, method, body)} />}
          {tab === 'legal' && <LegalPublishPanel call={(path, method, body) => api(path, method, body)} />}
          {tab === 'stages' && <PlanStagesPanel call={(path, method, body) => api(path, method, body)} />}
          {/* The same panel the home tab draws: the words, the chips and the order of the sections. It lives here too so
          «تحكم الموقع» is the one place he has to remember, and both screens write the same settings row. */}
          {tab === 'sitehome' && <HomepageSettingsPanel call={(path, method, body) => api(path, method, body)} />}
          {tab === 'contact' && (
            <>
              <SiteNavSettingsPanel call={(path, method, body) => api(path, method, body)} />
              <SiteContactSettingsPanel call={(path, method, body) => api(path, method, body)} />
            </>
          )}
          {tab === 'home' && <HomepageSettingsPanel call={(path, method, body) => api(path, method, body)} />}
          {tab === 'security' && <SecurityPanel call={(path, method, body) => api(path, method, body)} />}
          {tab === 'account' && <AccountTab setMsg={setMsg} />}
        </div>
      </section>
    </main>
  );
}
