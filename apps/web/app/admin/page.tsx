'use client';

import AdminOverview from '../_components/AdminOverview';
import LaunchChecklist from '../_components/LaunchChecklist';
import { useCallback, useEffect, useState } from 'react';
import LoginForm from '../_components/LoginForm';
import type { LoginResult } from '../_components/LoginForm';
import { ADMIN_RECOVERY } from '../_components/LoginForm';
import ReportsPanel from '../_components/ReportsPanel';
import HourlyReport from '../_components/HourlyReport';
import AdminPaymentsDirectory from '../_components/AdminPaymentsDirectory';
import AutomationPanel from '../_components/AutomationPanel';
import { apiBase } from '../_lib/api-base';
import { apiClient, getCsrfToken, setCsrfToken } from '../_lib/api-client';
import { openPanel } from './manage/reads';
import SiteHeader from '../_components/SiteHeader';
import { doctorName } from '../_lib/names';

type Org = {
  id: string;
  name: string;
  type: string;
  verificationStatus: string;
  branches: Array<{ id: string; name: string; addressLine: string; village: { nameAr: string } }>;
};
type Doctor = {
  id: string;
  fullName: string;
  verification: string;
  credentialRef: string | null;
  specialties: Array<{ specialty: { nameAr: string } }>;
};
type Branch = {
  id: string;
  name: string;
  isActive: boolean;
  canActivate: boolean;
  village: { nameAr: string };
  organization: { id: string; name: string; verificationStatus: string };
  services: Array<{
    id: string;
    isActive: boolean;
    canActivate: boolean;
    medicalService: { nameAr: string };
    doctor: { fullName: string } | null;
  }>;
};
type Dash = {
  organizationsPending: number;
  organizationsVerified: number;
  doctorsPending: number;
  branchesInactive: number;
  servicesInactive: number;
};

const api = apiClient('/platform-admin');

export default function AdminPage() {
  const [checking, setChecking] = useState(true);
  const [authed, setAuthed] = useState(false);
  const [msg, setMsg] = useState('');
  const [dash, setDash] = useState<Dash | null>(null);
  // The queues are three slow reads on a free server; until they land the page must say it is loading rather than
  // report an empty queue, or a registration that did arrive looks like one that never came.
  const [loaded, setLoaded] = useState(false);
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [showExtras, setShowExtras] = useState(false);
  const [showOv, setShowOv] = useState(false);
  const [showAutomation, setShowAutomation] = useState(false);
  const [showReports, setShowReports] = useState(false);
  const [repOrg, setRepOrg] = useState('');
  const loadRep = useCallback(async (path: string) => {
    const r = await api(path);
    return { ok: r.ok, data: r.data };
  }, []);
  const loadExtra = useCallback((path: string, method = 'GET', body?: unknown) => api(path, method, body), []);
  const [reasons, setReasons] = useState<Record<string, string>>({});

  /** Returns true when the rows refused the session, which is the one case worth saying out loud. */
  const load = useCallback(async (quiet = false) => {
    try {
      const [d, q, bq] = await Promise.all([api('/dashboard'), api('/review-queues'), api('/branches')]);
      if (bq.ok) setBranches((bq.data as { branches: Branch[] }).branches);
      if (d.status === 401 || q.status === 401) {
        setAuthed(false);
        if (!quiet) setMsg('انتهت الجلسة. سجل دخول تاني.');
        return true;
      }
      if (d.ok) setDash(d.data as Dash);
      if (q.ok) {
        setOrgs((q.data as { organizations: Org[] }).organizations);
        setDoctors((q.data as { doctors: Doctor[] }).doctors);
      }
      return false;
    } finally {
      // Whatever came back, stop saying «loading»: a request that failed is not a queue still on its way.
      setLoaded(true);
    }
  }, []);

  // Reload or reopen the page: pick the session up again instead of asking for the password.
  //
  // One request carries the session and the three queues, because on this instance the four separate requests cost
  // half a second more than the one that carries the same answers. If it does not come, the page opens the old way:
  // the queues and the session check beside each other, which is what it did before.
  //
  // Which of the two refused decides what he is told. Health refusing is simply nobody signed in, and the login form
  // says that on its own. Health accepting while the rows refuse is a session that ended under him, and that is worth
  // a line, so it is still said, at the point where both answers are in hand.
  useEffect(() => {
    let alive = true;
    void (async () => {
      const opening = await openPanel('review');
      if (!alive) return;
      if (opening.ok && opening.data?.health) {
        setCsrfToken(opening.data.health.csrfToken ?? '');
        const review = opening.data.review ?? {};
        if (review.dashboard) setDash(review.dashboard as Dash);
        const queues = review.queues as { organizations: Org[]; doctors: Doctor[] } | undefined;
        if (queues) {
          setOrgs(queues.organizations);
          setDoctors(queues.doctors);
        }
        const branches = review.branches as { branches: Branch[] } | undefined;
        if (branches) setBranches(branches.branches);
        setLoaded(true);
        setAuthed(true);
        setChecking(false);
        return;
      }
      const rowsRefused = await load(true);
      let ok = false;
      try {
        const r = await api('/health');
        ok = r.ok;
        if (ok) setCsrfToken((r.data as { csrfToken?: string | null }).csrfToken ?? '');
      } catch {
        /* not signed in */
      }
      if (!alive) return;
      if (ok && rowsRefused) setMsg('انتهت الجلسة. سجل دخول تاني.');
      else if (ok) setAuthed(true);
      setChecking(false);
    })();
    return () => {
      alive = false;
    };
  }, [load]);

  async function login(email: string, password: string): Promise<LoginResult> {
    setMsg('');
    let r: Awaited<ReturnType<typeof api>>;
    try {
      r = await api('/login', 'POST', { email, password });
    } catch {
      return { ok: false, status: 0, networkError: true };
    }
    if (!r.ok) return { ok: false, status: r.status };
    // Password accepted, second factor required: the form asks for the code and calls loginTotp with this challenge.
    const challenge = (r.data as { challenge?: string }).challenge;
    if ((r.data as { totpRequired?: boolean }).totpRequired && challenge) return { ok: false, status: r.status, totpChallenge: challenge };
    setCsrfToken((r.data as { csrfToken?: string }).csrfToken ?? '');
    setAuthed(true);
    void load();
    return { ok: true, status: r.status };
  }
  async function loginTotp(challenge: string, code: string): Promise<LoginResult> {
    setMsg('');
    let r: Awaited<ReturnType<typeof api>>;
    try {
      r = await api('/login/totp', 'POST', { challenge, code });
    } catch {
      return { ok: false, status: 0, networkError: true };
    }
    if (!r.ok) return { ok: false, status: r.status };
    setCsrfToken((r.data as { csrfToken?: string }).csrfToken ?? '');
    setAuthed(true);
    void load();
    return { ok: true, status: r.status };
  }
  async function review(kind: 'organizations' | 'doctors', id: string, decision: 'VERIFIED' | 'REJECTED') {
    const reason = (reasons[id] ?? '').trim();
    if (reason.length < 5) {
      setMsg('اكتب سبب القرار (5 حروف على الأقل).');
      return;
    }
    const r = await api(`/${kind}/${id}/review`, 'POST', { decision, reason });
    setMsg(r.ok ? (decision === 'VERIFIED' ? 'تم التوثيق.' : 'تم الرفض.') : 'العملية فشلت.');
    if (r.ok) {
      setReasons((x) => ({ ...x, [id]: '' }));
      void load();
    }
  }
  async function activate(b: Branch, serviceId: string | null, active: boolean) {
    const key = serviceId ?? b.id;
    const reason = (reasons[key] ?? '').trim();
    if (reason.length < 5) {
      setMsg('اكتب سبب القرار (5 حروف على الأقل).');
      return;
    }
    const r = await api(
      `/organizations/${b.organization.id}/branches/${b.id}${serviceId ? `/services/${serviceId}` : ''}/activation`,
      'POST',
      { active, reason },
    );
    setMsg(r.ok ? (active ? 'تم التفعيل.' : 'تم الإيقاف.') : 'العملية رفضت. تأكد إن المنشأة والطبيب موثقين.');
    if (r.ok) {
      setReasons((x) => ({ ...x, [key]: '' }));
      void load();
    }
  }
  async function logout() {
    await api('/logout', 'DELETE');
    setCsrfToken('');
    setAuthed(false);
    setDash(null);
    setOrgs([]);
    setDoctors([]);
    setBranches([]);
  }

  return (
    <main className="shell manage-page">
      <SiteHeader extra={[{ href: '/admin/manage', label: 'لوحة التحكم الكاملة' }]} nav="none" cta={false} />
      {!authed ? (
        <LoginForm
          title="دخول الإدارة"
          idLabel="البريد الإلكتروني"
          idKind="email"
          submit={login}
          submitTotp={loginTotp}
          checking={checking}
          recovery={ADMIN_RECOVERY}
          footer={msg ? <p className="manage-message">{msg}</p> : undefined}
        />
      ) : (
        <section className="results-head page-head">
          <h1>مراجعة التوثيق</h1>
          {dash && (
            <LaunchChecklist
              organizationsVerified={dash.organizationsVerified}
              organizationsPending={dash.organizationsPending}
              doctorsPending={dash.doctorsPending}
              activeBranches={branches.filter((b) => b.isActive).length}
              activeServices={branches.reduce((n, b) => n + b.services.filter((sv) => sv.isActive).length, 0)}
            />
          )}
          {dash && (
            <p>
              منشآت تنتظر: {dash.organizationsPending} · موثقة: {dash.organizationsVerified} · أطباء ينتظرون: {dash.doctorsPending}
            </p>
          )}
          <button type="button" onClick={() => setShowOv(!showOv)}>
            {showOv ? 'إخفاء الملخص' : 'ملخص المنصة وسجل المراجعة'}
          </button>
          <button type="button" onClick={() => setShowReports(!showReports)}>
            {showReports ? 'إخفاء التقارير' : 'تقارير الحجوزات والإحصائيات'}
          </button>
          <button type="button" onClick={() => setShowAutomation(!showAutomation)}>
            {showAutomation ? 'إخفاء حالة الأتمتة' : 'حالة الأتمتة والتقرير اليومي'}
          </button>
          <button type="button" onClick={() => setShowExtras(!showExtras)}>
            {showExtras ? 'إخفاء الدفع والأماكن' : 'الدفع والأماكن'}
          </button>
          <button type="button" className="danger-button" onClick={() => void logout()}>
            خروج
          </button>
          {msg && <p className="manage-message">{msg}</p>}
          {showOv && <AdminOverview call={loadRep} />}
          {showAutomation && <AutomationPanel call={loadRep} />}
          {showExtras && <AdminPaymentsDirectory call={loadExtra} />}
          {showReports && (
            <>
              <label htmlFor="rep-org">العيادة</label>
              <select id="rep-org" value={repOrg} onChange={(e) => setRepOrg(e.target.value)}>
                <option value="">كل العيادات</option>
                {[...new Map(branches.map((b) => [b.organization.id, b.organization.name])).entries()].map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
              <ReportsPanel load={loadRep} base="/reports" extra={repOrg ? `organizationId=${repOrg}` : undefined} />
              <HourlyReport load={loadRep} base="/reports" extra={repOrg ? `organizationId=${repOrg}` : undefined} />
            </>
          )}
          <h2>المنشآت</h2>
          <div className="results-list">
            {!loaded ? (
              <div className="empty-state">
                <p>جاري التحميل…</p>
              </div>
            ) : orgs.length ? (
              orgs.map((o) => (
                <article className="result-card" key={o.id}>
                  <h2>
                    {o.name} <span className="result-type">{o.type}</span>
                  </h2>
                  {o.branches.map((b) => (
                    <p key={b.id}>
                      {b.name} · {b.village.nameAr} · {b.addressLine}
                    </p>
                  ))}
                  <input
                    aria-label="سبب القرار"
                    placeholder="سبب القرار"
                    value={reasons[o.id] ?? ''}
                    onChange={(e) => setReasons((x) => ({ ...x, [o.id]: e.target.value }))}
                    style={{ width: '100%', padding: 10, margin: '8px 0' }}
                  />
                  <div className="result-meta">
                    <button type="button" onClick={() => void review('organizations', o.id, 'VERIFIED')}>
                      توثيق
                    </button>
                    <button type="button" className="danger-button" onClick={() => void review('organizations', o.id, 'REJECTED')}>
                      رفض
                    </button>
                  </div>
                </article>
              ))
            ) : (
              <div className="empty-state">
                <p>مفيش منشآت في قائمة المراجعة.</p>
              </div>
            )}
          </div>
          <h2>الأطباء</h2>
          <div className="results-list">
            {!loaded ? (
              <div className="empty-state">
                <p>جاري التحميل…</p>
              </div>
            ) : doctors.length ? (
              doctors.map((d) => (
                <article className="result-card" key={d.id}>
                  <h2>د. {doctorName(d.fullName)}</h2>
                  <p>{d.specialties.map((s) => s.specialty.nameAr).join('، ')}</p>
                  <p>{d.credentialRef ? `المرجع: ${d.credentialRef}` : 'بدون مرجع ترخيص'}</p>
                  <input
                    aria-label="سبب القرار"
                    placeholder="سبب القرار"
                    value={reasons[d.id] ?? ''}
                    onChange={(e) => setReasons((x) => ({ ...x, [d.id]: e.target.value }))}
                    style={{ width: '100%', padding: 10, margin: '8px 0' }}
                  />
                  <div className="result-meta">
                    <button type="button" onClick={() => void review('doctors', d.id, 'VERIFIED')}>
                      توثيق
                    </button>
                    <button type="button" className="danger-button" onClick={() => void review('doctors', d.id, 'REJECTED')}>
                      رفض
                    </button>
                  </div>
                </article>
              ))
            ) : (
              <div className="empty-state">
                <p>مفيش أطباء في قائمة المراجعة.</p>
              </div>
            )}
          </div>
          <h2>الفروع والخدمات</h2>
          <div className="results-list">
            {!loaded ? (
              <div className="empty-state">
                <p>جاري التحميل…</p>
              </div>
            ) : branches.length ? (
              branches.map((b) => (
                <article className="result-card" key={b.id}>
                  <h2>
                    {b.name} · {b.organization.name} <span className="result-type">{b.isActive ? 'مفعّل' : 'غير مفعّل'}</span>
                  </h2>
                  <p>
                    {b.village.nameAr} · المنشأة: {b.organization.verificationStatus === 'VERIFIED' ? 'موثقة' : 'غير موثقة'}
                  </p>
                  <input
                    aria-label={`سبب قرار الفرع ${b.name}`}
                    placeholder="سبب القرار"
                    value={reasons[b.id] ?? ''}
                    onChange={(e) => setReasons((x) => ({ ...x, [b.id]: e.target.value }))}
                    style={{ width: '100%', padding: 10, margin: '8px 0' }}
                  />
                  <div className="result-meta">
                    {b.isActive ? (
                      <button type="button" className="danger-button" onClick={() => void activate(b, null, false)}>
                        إيقاف الفرع
                      </button>
                    ) : b.canActivate ? (
                      <button type="button" onClick={() => void activate(b, null, true)}>
                        تفعيل الفرع
                      </button>
                    ) : (
                      <span>لا يمكن التفعيل قبل توثيق المنشأة</span>
                    )}
                  </div>
                  {b.services.map((sv) => (
                    <div key={sv.id} style={{ borderTop: '1px solid #dce5e9', marginTop: 8, paddingTop: 8 }}>
                      <p>
                        {sv.medicalService.nameAr}
                        {sv.doctor ? ` · د. ${doctorName(sv.doctor.fullName)}` : ''} · {sv.isActive ? 'مفعّلة' : 'غير مفعّلة'}
                      </p>
                      <input
                        aria-label={`سبب قرار الخدمة ${sv.medicalService.nameAr}`}
                        placeholder="سبب القرار"
                        value={reasons[sv.id] ?? ''}
                        onChange={(e) => setReasons((x) => ({ ...x, [sv.id]: e.target.value }))}
                        style={{ width: '100%', padding: 10, margin: '8px 0' }}
                      />
                      <div className="result-meta">
                        {sv.isActive ? (
                          <button type="button" className="danger-button" onClick={() => void activate(b, sv.id, false)}>
                            إيقاف الخدمة
                          </button>
                        ) : sv.canActivate ? (
                          <button type="button" onClick={() => void activate(b, sv.id, true)}>
                            تفعيل الخدمة
                          </button>
                        ) : (
                          <span>
                            {!b.isActive
                              ? 'فعّل الفرع أولاً'
                              : b.organization.verificationStatus !== 'VERIFIED'
                                ? 'وثّق المنشأة الأول'
                                : 'الطبيب غير موثق'}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </article>
              ))
            ) : (
              <div className="empty-state">
                <p>مفيش فروع.</p>
              </div>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
