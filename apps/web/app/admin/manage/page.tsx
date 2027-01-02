'use client';

import SiteHeader from '../../_components/SiteHeader';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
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
import WhatsappTemplatesPanel from '../../_components/WhatsappTemplatesPanel';
import LegalPublishPanel from '../../_components/LegalPublishPanel';
import PlanStagesPanel from '../../_components/PlanStagesPanel';
import HomepageSettingsPanel from '../../_components/HomepageSettingsPanel';
import type { LoginResult } from '../../_components/LoginForm';
import { ADMIN_RECOVERY } from '../../_components/LoginForm';
import { apiClient, getCsrfToken, setCsrfToken } from '../../_lib/api-client';
import { api, onSessionLost, openPanel, prefetchReads } from './shared';
import AdminSections from './AdminSections';
import NavIcon from '../../_components/NavIcon';
import { GROUPS, TAB_KEYS } from './groups';
import type { AdminTab, SectionCounts } from './groups';
import { PagesTab } from './tabs/PagesTab';
import { ItemsTab } from './tabs/ItemsTab';
import { LabQueueTab } from './tabs/LabQueueTab';
import { OrgsTab } from './tabs/OrgsTab';
import { ServicesTab } from './tabs/ServicesTab';
import { DoctorsTab } from './tabs/DoctorsTab';
import { SpecialtiesTab } from './tabs/SpecialtiesTab';
import { DiagnosisTagsTab } from './tabs/DiagnosisTagsTab';
import { SpecialtyFormsTab } from './tabs/SpecialtyFormsTab';
import { HomeBlocksTab } from './tabs/HomeBlocksTab';
import { FeaturedTab } from './tabs/FeaturedTab';
import { ListingsTab } from './tabs/ListingsTab';
import { ClaimsTab } from './tabs/ClaimsTab';
import { PlacesTab } from './tabs/PlacesTab';
import { UsersTab } from './tabs/UsersTab';
import { PatientsTab } from './tabs/PatientsTab';
import { MedicalRecordTab } from './tabs/MedicalRecordTab';
import { PaymentsTab } from './tabs/PaymentsTab';
import { BookingsTab } from './tabs/BookingsTab';
import { AnalyticsTab } from './tabs/AnalyticsTab';
import { AuditTab } from './tabs/AuditTab';
import { ReviewsTab } from './tabs/ReviewsTab';
import { AccountTab } from './tabs/AccountTab';
import { SeoTab } from './tabs/SeoTab';
import { WaitlistTab } from './tabs/WaitlistTab';
import { FollowUpsTab } from './tabs/FollowUpsTab';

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
  items: ['/manage/organizations'],
  lab: ['/manage/organizations'],
  services: ['/manage/medical-services'],
  doctors: ['/manage/doctors', '/manage/organizations', '/manage/specialties'],
  specialties: ['/manage/specialties'],
  forms: ['/manage/specialty-forms'],
  blocks: ['/manage/home-blocks'],
  featured: ['/manage/directory-listings'],
  listings: ['/manage/directory-listings', '/manage/organizations'],
  claims: ['/manage/directory-claims?status=PENDING'],
  places: ['/manage/places'],
  bookings: ['/manage/bookings?', '/manage/organizations'],
  bookingcodes: ['/manage/booking-codes'],
  whatsapp: ['/manage/whatsapp'],
  users: ['/manage/users'],
  patients: ['/manage/patient-accounts'],
  medicalrecord: ['/manage/medical-record'],
  payments: ['/manage/payments?days=30'],
  analytics: ['/manage/analytics?days=30'],
  audit: ['/audit-log?limit=25&page=1'],
};

/** How many sections the panel keeps on the page at once. Each one holds its own rows, so the list has a ceiling. */
const MAX_OPEN_TABS = 8;

export default function ManagePage() {
  const [authed, setAuthed] = useState(false);
  const [checking, setChecking] = useState(true);
  // Why the panel is back on the login screen, when it was a session that ended rather than a fresh visit.
  const [sessionNote, setSessionNote] = useState('');
  const [tab, setTab] = useState<AdminTab>('orgs');
  // A section that was opened once stays on the page, hidden, instead of being thrown away and read again on every
  // visit. Eight is the ceiling: each open section holds its own rows, and the panel has forty-four of them, so the oldest
  // one leaves when a ninth is opened. The one on screen is never the one that leaves.
  const [openTabs, setOpenTabs] = useState<AdminTab[]>(['orgs']);
  // Where each section was left, so coming back to it lands where it was left rather than at the top of the page.
  const scrollByTab = useRef<Record<string, number>>({});
  const lastTab = useRef<AdminTab>('orgs');
  const [secAlert, setSecAlert] = useState<{ count: number; first: string } | null>(null);
  const [inboxAlert, setInboxAlert] = useState<{ count: number; who: string } | null>(null);
  const [msg, setMsg] = useState('');
  // What is waiting in each section, as the API counts it. Null until it answers: the sections screen draws no numbers
  // it does not have, so a slow answer is a screen without a queue block, not a block of zeros.
  const [counts, setCounts] = useState<SectionCounts | null>(null);
  // A phone opens on the sections screen, a wide screen on the tab strip it always had. A section named in the address
  // (#places) opens on itself at either width, which is what a link into the panel means.
  const [narrow, setNarrow] = useState(false);
  const [sectionsOpen, setSectionsOpen] = useState(() => typeof window !== 'undefined' && !window.location.hash.replace(/^#/, ''));
  // The panel's own element. Choosing a section brings what it opened into view: on a phone the row of sections is
  // taller than the screen, and a press that changes a panel nobody can see reads as a press that did nothing.
  const panelRef = useRef<HTMLDivElement | null>(null);
  const selectTab = (k: AdminTab) => {
    setTab(k);
    setMsg('');
    // Choosing a section is leaving the screen of sections: the next look at the panel is the section he is in.
    setSectionsOpen(false);
  };
  const backToSections = () => {
    setSectionsOpen(true);
    setMsg('');
    if (typeof window !== 'undefined' && window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  };
  // The one width the phone layout owns, the same ceiling the stylesheet uses: below it the panel is a screen of
  // sections, above it the strip of tabs. 1023px, not 700px, because a tablet in portrait has no room for 37 tabs either.
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 1023px)');
    const sync = () => setNarrow(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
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
  // The section being opened joins the ones kept on the page, and the oldest one leaves when the list is full.
  useEffect(() => {
    setOpenTabs((prev) => {
      if (prev[prev.length - 1] === tab) return prev;
      const next = [...prev.filter((t) => t !== tab), tab];
      return next.length > MAX_OPEN_TABS ? next.slice(next.length - MAX_OPEN_TABS) : next;
    });
  }, [tab]);

  // Where the section being left was left. It is read here, before the next one is drawn, because reading it after the
  // switch reads the new layout instead of the old one.
  useEffect(() => {
    const previous = lastTab.current;
    if (previous !== tab) scrollByTab.current[previous] = window.scrollY;
    lastTab.current = tab;
  }, [tab]);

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
    // Back on a section that was already open: the page goes to where he left it, and nothing chases the top while the
    // rows settle, because they are the same rows that were already there.
    const saved = scrollByTab.current[tab];
    if (typeof saved === 'number') {
      const restore = () => window.scrollTo({ top: saved, left: 0, behavior: 'auto' });
      restore();
      const frame = window.requestAnimationFrame(restore);
      return () => window.cancelAnimationFrame(frame);
    }
    // A section opened for the first time: put the panel at the top, and keep putting it there while its data arrives.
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
        setSectionsOpen(false);
        return;
      }
      if ((TAB_KEYS as readonly string[]).includes(key)) {
        setTab(key as AdminTab);
        setSectionsOpen(false);
      }
    };
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
  }, []);
  // The two banners above the panel: a security alert that is running, and messages that came in through /contact or
  // /partner and have to be answered. Both are asked beside the session check rather than after it, and then every
  // minute the panel stays open: no email, no push service, nothing to buy. Neither is ever why the panel waits.
  const loadAlerts = useCallback(async () => {
    const [s, i, c] = await Promise.all([api('/security/status'), api('/manage/inbox/unread'), api('/manage/section-counts')]);
    if (c.ok) setCounts(c.data as SectionCounts);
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
  return (
    <main className="shell manage-page">
      {/* On a phone the screen of sections is the top of the panel, so it carries no «رجوع»: the way out of the panel
          is «خروج» in the row below. Inside a section the row is back. */}
      <SiteHeader extra={[{ href: '/admin', label: 'مراجعة التوثيق' }]} nav="none" cta={false} back={!(narrow && sectionsOpen)} />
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
        {/* A phone gets the screen of sections, and nothing else: no tab strip under it, no panel behind it. */}
        {narrow && sectionsOpen ? (
          <AdminSections counts={counts} onSelect={selectTab} />
        ) : (
          <>
            {/* Inside a section, the way back to the sections. It sits above the section and says where it goes; «خروج»
                in the header is the account, and the two never look alike. */}
            {narrow && (
              <button type="button" className="admin-back" onClick={backToSections} data-admin-back>
                <NavIcon name="back" size={18} />
                كل الأقسام
              </button>
            )}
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
              <p
                role="alert"
                className="manage-message admin-msg"
                style={{ borderColor: '#a83232', background: '#fdeaea', fontWeight: 700 }}
              >
                فيه تنبيه أمني شغال دلوقتي ({secAlert.first}). افتح تبويب «الأمان والتنبيهات» للتفاصيل.
                <button type="button" style={{ marginInlineStart: 8 }} onClick={() => setTab('security')}>
                  افتح
                </button>
              </p>
            )}
            {inboxAlert && (
              <p
                role="status"
                className="manage-message admin-msg"
                style={{ borderColor: '#0f6b4f', background: '#eef7f5', fontWeight: 700 }}
              >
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
              {openTabs.includes('orgs') && (
                <TabPanel shown={tab === 'orgs'}>
                  <OrgsTab setMsg={setMsg} />
                </TabPanel>
              )}
              {openTabs.includes('pages') && (
                <TabPanel shown={tab === 'pages'}>
                  <PagesTab setMsg={setMsg} />
                </TabPanel>
              )}
              {openTabs.includes('items') && (
                <TabPanel shown={tab === 'items'}>
                  <ItemsTab setMsg={setMsg} />
                </TabPanel>
              )}
              {openTabs.includes('services') && (
                <TabPanel shown={tab === 'services'}>
                  <ServicesTab setMsg={setMsg} />
                </TabPanel>
              )}
              {openTabs.includes('doctors') && (
                <TabPanel shown={tab === 'doctors'}>
                  <DoctorsTab setMsg={setMsg} />
                </TabPanel>
              )}
              {openTabs.includes('specialties') && (
                <TabPanel shown={tab === 'specialties'}>
                  <SpecialtiesTab setMsg={setMsg} />
                </TabPanel>
              )}
              {openTabs.includes('diagnosis') && (
                <TabPanel shown={tab === 'diagnosis'}>
                  <DiagnosisTagsTab setMsg={setMsg} />
                </TabPanel>
              )}
              {openTabs.includes('forms') && (
                <TabPanel shown={tab === 'forms'}>
                  <SpecialtyFormsTab setMsg={setMsg} />
                </TabPanel>
              )}
              {openTabs.includes('blocks') && (
                <TabPanel shown={tab === 'blocks'}>
                  <HomeBlocksTab setMsg={setMsg} />
                </TabPanel>
              )}
              {openTabs.includes('featured') && (
                <TabPanel shown={tab === 'featured'}>
                  <FeaturedTab setMsg={setMsg} />
                </TabPanel>
              )}
              {openTabs.includes('listings') && (
                <TabPanel shown={tab === 'listings'}>
                  <ListingsTab setMsg={setMsg} />
                </TabPanel>
              )}
              {openTabs.includes('claims') && (
                <TabPanel shown={tab === 'claims'}>
                  <ClaimsTab setMsg={setMsg} />
                </TabPanel>
              )}
              {openTabs.includes('places') && (
                <TabPanel shown={tab === 'places'}>
                  <PlacesTab setMsg={setMsg} />
                </TabPanel>
              )}
              {openTabs.includes('bookings') && (
                <TabPanel shown={tab === 'bookings'}>
                  <BookingsTab setMsg={setMsg} />
                </TabPanel>
              )}
              {openTabs.includes('lab') && (
                <TabPanel shown={tab === 'lab'}>
                  <LabQueueTab setMsg={setMsg} />
                </TabPanel>
              )}
              {openTabs.includes('followups') && (
                <TabPanel shown={tab === 'followups'}>
                  <FollowUpsTab setMsg={setMsg} />
                </TabPanel>
              )}
              {openTabs.includes('bookingcodes') && (
                <TabPanel shown={tab === 'bookingcodes'}>
                  <BookingCodesPanel call={(path, method, body) => api(path, method, body)} />
                </TabPanel>
              )}
              {openTabs.includes('whatsapp') && (
                <TabPanel shown={tab === 'whatsapp'}>
                  <WhatsappTemplatesPanel call={(path, method, body) => api(path, method, body)} />
                </TabPanel>
              )}
              {openTabs.includes('users') && (
                <TabPanel shown={tab === 'users'}>
                  <UsersTab setMsg={setMsg} />
                </TabPanel>
              )}
              {openTabs.includes('patients') && (
                <TabPanel shown={tab === 'patients'}>
                  <PatientsTab setMsg={setMsg} />
                </TabPanel>
              )}
              {openTabs.includes('medicalrecord') && (
                <TabPanel shown={tab === 'medicalrecord'}>
                  <MedicalRecordTab setMsg={setMsg} />
                </TabPanel>
              )}
              {openTabs.includes('payments') && (
                <TabPanel shown={tab === 'payments'}>
                  <PaymentsTab setMsg={setMsg} />
                </TabPanel>
              )}
              {openTabs.includes('analytics') && (
                <TabPanel shown={tab === 'analytics'}>
                  <AnalyticsTab setMsg={setMsg} />
                </TabPanel>
              )}
              {openTabs.includes('reviews') && (
                <TabPanel shown={tab === 'reviews'}>
                  <ReviewsTab setMsg={setMsg} />
                </TabPanel>
              )}
              {openTabs.includes('audit') && (
                <TabPanel shown={tab === 'audit'}>
                  <AuditTab />
                </TabPanel>
              )}
              {openTabs.includes('announcements') && (
                <TabPanel shown={tab === 'announcements'}>
                  <AnnouncementsPanel call={(path, method, body) => api(path, method, body)} />
                </TabPanel>
              )}
              {openTabs.includes('growth') && (
                <TabPanel shown={tab === 'growth'}>
                  <GrowthPanel call={(path, method, body) => api(path, method, body)} />
                </TabPanel>
              )}
              {openTabs.includes('review') && (
                <TabPanel shown={tab === 'review'}>
                  <ReviewQueuePanel call={(path, method, body) => api(path, method, body)} />
                </TabPanel>
              )}
              {openTabs.includes('inbox') && (
                <TabPanel shown={tab === 'inbox'}>
                  <AdminInboxPanel call={(path, method, body) => api(path, method, body)} />
                </TabPanel>
              )}
              {openTabs.includes('site') && (
                <TabPanel shown={tab === 'site'}>
                  <SiteAppearancePanel call={(path, method, body) => api(path, method, body)} />
                </TabPanel>
              )}
              {openTabs.includes('visibility') && (
                <TabPanel shown={tab === 'visibility'}>
                  <SiteVisibilityPanel call={(path, method, body) => api(path, method, body)} />
                </TabPanel>
              )}
              {openTabs.includes('seo') && (
                <TabPanel shown={tab === 'seo'}>
                  <SeoTab setMsg={setMsg} />
                </TabPanel>
              )}
              {openTabs.includes('reports') && (
                <TabPanel shown={tab === 'reports'}>
                  <ReportSwitchesPanel call={(path, method, body) => api(path, method, body)} />
                </TabPanel>
              )}
              {openTabs.includes('plans') && (
                <TabPanel shown={tab === 'plans'}>
                  <PlanSettingsPanel call={(path, method, body) => api(path, method, body)} />
                </TabPanel>
              )}
              {openTabs.includes('rules') && (
                <TabPanel shown={tab === 'rules'}>
                  <PlatformRulesPanel call={(path, method, body) => api(path, method, body)} />
                </TabPanel>
              )}
              {openTabs.includes('waitlist') && (
                <TabPanel shown={tab === 'waitlist'}>
                  <WaitlistTab
                    call={async (path, method, body) => {
                      const r = await api(path, method, body);
                      return { ok: r.ok, data: r.data as Record<string, unknown> };
                    }}
                  />
                </TabPanel>
              )}
              {openTabs.includes('texts') && (
                <TabPanel shown={tab === 'texts'}>
                  <SiteTextsPanel call={(path, method, body) => api(path, method, body)} />
                </TabPanel>
              )}
              {openTabs.includes('legal') && (
                <TabPanel shown={tab === 'legal'}>
                  <LegalPublishPanel call={(path, method, body) => api(path, method, body)} />
                </TabPanel>
              )}
              {openTabs.includes('stages') && (
                <TabPanel shown={tab === 'stages'}>
                  <PlanStagesPanel call={(path, method, body) => api(path, method, body)} />
                </TabPanel>
              )}
              {/* The same panel the home tab draws: the words, the chips and the order of the sections. It lives here too so
          «تحكم الموقع» is the one place he has to remember, and both screens write the same settings row. */}
              {openTabs.includes('sitehome') && (
                <TabPanel shown={tab === 'sitehome'}>
                  <HomepageSettingsPanel call={(path, method, body) => api(path, method, body)} />
                </TabPanel>
              )}
              {openTabs.includes('contact') && (
                <TabPanel shown={tab === 'contact'}>
                  <SiteNavSettingsPanel call={(path, method, body) => api(path, method, body)} />
                  <SiteContactSettingsPanel call={(path, method, body) => api(path, method, body)} />
                </TabPanel>
              )}
              {openTabs.includes('home') && (
                <TabPanel shown={tab === 'home'}>
                  <HomepageSettingsPanel call={(path, method, body) => api(path, method, body)} />
                </TabPanel>
              )}
              {openTabs.includes('security') && (
                <TabPanel shown={tab === 'security'}>
                  <SecurityPanel call={(path, method, body) => api(path, method, body)} />
                </TabPanel>
              )}
              {openTabs.includes('account') && (
                <TabPanel shown={tab === 'account'}>
                  <AccountTab setMsg={setMsg} />
                </TabPanel>
              )}
            </div>
          </>
        )}
      </section>
    </main>
  );
}

/**
 * A section of the panel, kept on the page while another one is on screen. `display: none` rather than a conditional
 * render: the section keeps its rows, its open row, its filters and its place, so coming back to it costs nothing and
 * looks like nothing happened. `hidden` is set as well so a screen reader skips it.
 */
function TabPanel({ shown, children }: { shown: boolean; children: ReactNode }) {
  return (
    <div
      hidden={!shown}
      // Kept on the page but out of everything else: `inert` keeps a kept section out of the tab order, out of the
      // accessibility tree and out of the way of the pointer, and `aria-hidden` says the same to a screen reader that
      // reads the attributes rather than the tree. Without them a hidden section is still clickable by a keyboard.
      aria-hidden={!shown}
      inert={!shown}
      style={{ display: shown ? undefined : 'none' }}
      data-admin-panel={shown ? 'shown' : 'hidden'}
    >
      {children}
    </div>
  );
}
