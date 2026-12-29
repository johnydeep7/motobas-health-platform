'use client';

import { useCallback, useEffect, useState } from 'react';
import LoginForm from '../../_components/LoginForm';
import type { LoginResult } from '../../_components/LoginForm';
import { STAFF_RECOVERY } from '../../_components/LoginForm';
import { apiBase } from '../../_lib/api-base';
import { arabicDigits } from '../../_lib/digits';
import { apiClient, getCsrfToken, setCsrfToken } from '../../_lib/api-client';
import SiteHeader from '../../_components/SiteHeader';
import ConfirmDialog from '../../_components/ConfirmDialog';

type Membership = { organizationId: string; branchId: string | null; role: string; organization: { name: string } };
type Member = {
  id: string;
  userId: string;
  displayName: string;
  email: string | null;
  phone: string | null;
  role: string;
  status: string;
  branchId: string | null;
  branchName: string | null;
  createdAt: string;
};
type Branch = { id: string; name: string };
type Specialty = { id: string; nameAr: string };

const ROLE_AR: Record<string, string> = {
  OWNER: 'صاحب المنشأة',
  MANAGER: 'مدير',
  DOCTOR: 'دكتور',
  RECEPTION: 'استقبال',
  STAFF: 'موظف',
  // «فني معمل»: the lab's own role. It works the requests and reads the catalogue; the catalogue itself, the page and
  // the team stay with the owner and the manager.
  LABORATORY: 'فني معمل',
};
const STATUS_AR: Record<string, string> = { ACTIVE: 'شغال', REVOKED: 'موقوف', INVITED: 'مدعو' };

const api = apiClient('');

/** The server's own sentence when it refuses a new member, so the screen can repeat it instead of guessing. */
const passwordReasonOf = (data: unknown): string | null => {
  const message = (data as { message?: string | string[] } | null)?.message;
  if (Array.isArray(message)) return message.filter(Boolean).join(' · ') || null;
  return typeof message === 'string' && message.trim() ? message : null;
};

export default function TeamPage() {
  const [checking, setChecking] = useState(true);
  const [memberships, setMemberships] = useState<Membership[] | null>(null);
  /** The kind of place the team belongs to: a laboratory is the only one that can give «فني معمل». */
  const [orgType, setOrgType] = useState('');
  // Signed in, but not as an owner or manager of this place: the screen is closed to them, and it has to look closed.
  // An empty list of places to manage used to fall through to the management section, leaving the add-member form on
  // screen for a doctor and inviting an action the server refuses.
  const [denied, setDenied] = useState(false);
  const [orgId, setOrgId] = useState('');
  const [orgName, setOrgName] = useState('');
  const [branches, setBranches] = useState<Branch[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [msg, setMsg] = useState('');
  /** The member whose access is about to be cut, while the page asks. */
  const [stopTarget, setStopTarget] = useState<Member | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    email: '',
    displayName: '',
    role: 'RECEPTION',
    branchId: '',
    temporaryPassword: '',
    specialtyId: '',
    photoUrl: '',
  });
  const [specialties, setSpecialties] = useState<Specialty[]>([]);

  const loadMembers = useCallback(async (id: string) => {
    const r = await api(`/organizations/${id}/members`);
    if (r.ok) setMembers(r.data as Member[]);
    else setMsg('مقدرناش نحمّل الفريق. جرّب تحديث الصفحة.');
  }, []);

  const enter = useCallback(
    async (user: { memberships: Membership[] }) => {
      const managed = user.memberships.filter((m) => !m.branchId && ['OWNER', 'MANAGER'].includes(m.role));
      setMemberships(managed);
      if (!managed.length) {
        // Reception and doctors land here from a link or a bookmark, and the screen they need is the day, not a refusal.
        // Anyone with a membership is sent to their own screen; only an account with nothing to run reads the message.
        // Reception lands here from a bookmark or a link and the screen it needs is the day, so it is sent there instead
        // of reading a refusal. A doctor keeps the closed screen: «صفحتي» is a different job, not this one with a link.
        const onlyDoctor = user.memberships.every((m) => m.role === 'DOCTOR');
        if (user.memberships.length && !onlyDoctor) {
          window.location.replace('/staff');
          return;
        }
        setDenied(true);
        setMsg('الشاشة دي لصاحب المنشأة أو المدير بس.');
        return;
      }
      const first = managed[0];
      setOrgId(first.organizationId);
      setOrgName(first.organization.name);
      const org = await api(`/organizations/${first.organizationId}`);
      if (org.ok) {
        setBranches((org.data as { branches: Branch[] }).branches ?? []);
        // The place's kind, so the role list offers «فني معمل» at a laboratory and nowhere else.
        setOrgType((org.data as { type?: string }).type ?? '');
      }
      const sp = await api(`/organizations/${first.organizationId}/specialties`);
      if (sp.ok) setSpecialties(sp.data as Specialty[]);
      await loadMembers(first.organizationId);
    },
    [loadMembers],
  );

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const r = await api('/auth/me');
        if (alive && r.ok) {
          setCsrfToken((r.data as { csrfToken?: string | null }).csrfToken ?? '');
          await enter((r.data as { user: { memberships: Membership[] } }).user);
        }
      } catch {
        /* not signed in */
      }
      if (alive) setChecking(false);
    })();
    return () => {
      alive = false;
    };
  }, [enter]);

  async function login(identifier: string, password: string): Promise<LoginResult> {
    setMsg('');
    let r: Awaited<ReturnType<typeof api>>;
    try {
      r = await api('/auth/login', 'POST', { identifier, password });
    } catch {
      return { ok: false, status: 0, networkError: true };
    }
    if (!r.ok) return { ok: false, status: r.status };
    setCsrfToken((r.data as { csrfToken?: string }).csrfToken ?? '');
    await enter((r.data as { user: { memberships: Membership[] } }).user);
    return { ok: true, status: r.status };
  }

  async function logout() {
    await api('/auth/logout', 'POST');
    setCsrfToken('');
    setMemberships(null);
    setMembers([]);
  }

  async function addMember() {
    setMsg('');
    // The branch is what a reception account is tied to: without it the account signs in to «الحساب مش مربوط بأي مكان».
    // A doctor is what patients search by, so his section is part of adding him, not a detail for later.
    if (form.role === 'DOCTOR' && !form.specialtyId) {
      setMsg('اختار تخصص الدكتور. من غيره ملفه بيطلع للمرضى «بدون تخصص مسجل» ومش بيتلاقى في البحث بالقسم اللي بيشتغل فيه.');
      return;
    }
    if (form.role === 'RECEPTION' && !form.branchId) {
      setMsg('اختار الفرع اللي الاستقبال بيشتغل فيه. من غير فرع، الحساب مش هيشوف حجوزات ولا طابور.');
      return;
    }
    setBusy(true);
    const body: Record<string, string | string[]> = { email: form.email.trim(), role: form.role };
    if (form.branchId) body.branchId = form.branchId;
    if (form.displayName.trim()) body.displayName = form.displayName.trim();
    if (form.temporaryPassword) {
      if (form.temporaryPassword.length < 12) {
        setMsg('كلمة المرور المؤقتة لازم ١٢ حرف على الأقل، والاسم والبريد زي ما هما.');
        return;
      }
      body.temporaryPassword = form.temporaryPassword;
    }
    // A doctor is added with the section he practises and, if he has one, a picture: the profile the clinic sees is
    // made here, not left for someone to fill in later.
    if (form.role === 'DOCTOR' && form.specialtyId) body.specialtyIds = [form.specialtyId];
    if (form.role === 'DOCTOR' && form.photoUrl.trim()) body.photoUrl = form.photoUrl.trim();
    const r = await api(`/organizations/${orgId}/members`, 'POST', body);
    setBusy(false);
    if (!r.ok) {
      setMsg(
        r.status === 409
          ? 'الشخص ده عضو في المنشأة بالفعل.'
          : r.status === 403
            ? 'مش مسموح لك تضيف الدور ده.'
            : r.status === 400
              ? (passwordReasonOf(r.data) ?? 'البيانات ناقصة. اتأكد من البريد والاسم، وكلمة المرور المؤقتة لو الحساب جديد.')
              : 'مقدرناش نضيف العضو. جرّب تاني، ولو المشكلة فضلت كلّم الدعم.',
      );
      return;
    }
    const added = r.data as { displayName: string; createdAccount: boolean };
    setMsg(
      added.createdAccount
        ? `تم إنشاء حساب لـ ${added.displayName} وإضافته للفريق. سلّمه كلمة المرور المؤقتة بنفسك.`
        : `تمت إضافة ${added.displayName} للفريق.`,
    );
    setForm({ email: '', displayName: '', role: 'RECEPTION', branchId: '', temporaryPassword: '', specialtyId: '', photoUrl: '' });
    await loadMembers(orgId);
  }

  /**
   * Suspending someone's access asks first, in the page's own box.
   *
   * It used to ask with `window.confirm`, and that was worse than it looked: the browser's own box is dismissed
   * silently by every automated browser, so the handler returned on its first line and the button did nothing at all —
   * no request, no message, no change — while a person clicking it by hand saw a confirmation. A button that cannot be
   * driven by a test is a button nobody can check. `ConfirmDialog` is the same question with focus, Escape and a
   * screen reader behind it, and a test can answer it.
   */
  async function setStatus(m: Member, status: 'ACTIVE' | 'REVOKED') {
    setMsg('');
    setBusy(true);
    const r = await api(`/organizations/${orgId}/members/${m.id}`, 'PATCH', { status });
    setBusy(false);
    if (!r.ok) {
      setMsg('مقدرناش نغيّر الوصول. جرّب تاني أو كلّم إدارة ميعاد.');
      return;
    }
    setMsg(status === 'REVOKED' ? `تم إيقاف وصول ${m.displayName}.` : `تم رجوع وصول ${m.displayName}.`);
    await loadMembers(orgId);
  }

  const active = members.filter((m) => m.status === 'ACTIVE');
  const stopped = members.filter((m) => m.status !== 'ACTIVE');

  return (
    <main className="shell manage-page">
      <SiteHeader extra={[{ href: '/staff', label: 'لوحة الاستقبال' }]} nav="none" cta={false} />
      {denied ? (
        <section className="results-head page-head">
          <h1>فريق العمل</h1>
          <p className="manage-message">{msg}</p>
          <a href="/staff" className="btn btn-ghost btn-sm">
            رجوع للحجوزات
          </a>
        </section>
      ) : !memberships ? (
        <LoginForm
          title="دخول الموظفين"
          idLabel="البريد الإلكتروني أو رقم الموبايل"
          idKind="identifier"
          submit={login}
          checking={checking}
          intro="فريق العمل متاح لصاحب المنشأة أو المدير."
          recovery={STAFF_RECOVERY}
          footer={<>{msg && <p className="manage-message">{msg}</p>}</>}
        />
      ) : (
        <section className="results-head page-head">
          <h1>فريق العمل{orgName ? ` - ${orgName}` : ''}</h1>
          <div className="inline-actions">
            {memberships && memberships.length > 1 && (
              <select
                className="field-inline"
                value={orgId}
                onChange={(e) => {
                  setOrgId(e.target.value);
                  void loadMembers(e.target.value);
                }}
              >
                {memberships.map((m) => (
                  <option key={m.organizationId} value={m.organizationId}>
                    {m.organization.name}
                  </option>
                ))}
              </select>
            )}
            <a href="/staff" className="btn btn-ghost btn-sm">
              رجوع للحجوزات
            </a>
            <button type="button" className="btn btn-ghost btn-sm btn-logout" onClick={() => void logout()}>
              خروج
            </button>
          </div>
          {msg && <p className="manage-message">{msg}</p>}

          <h2>إضافة عضو</h2>
          <p className="security-note">
            لو الشخص عنده حساب على المنصة، اكتب بريده وبس. لو حساب جديد، اكتب اسمه وكلمة مرور مؤقتة وسلّمها له بنفسك، ويقدر يغيّرها بعد كده.
            الدكتور بيتعمل له ملف طبيب مربوط بالحساب، فبيدخل يلاقي يومه ومرضاه وأرقامه.
          </p>
          <div className="inline-actions">
            <input
              className="field-inline"
              type="email"
              placeholder="البريد الإلكتروني"
              aria-label="البريد الإلكتروني"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
            <input
              className="field-inline"
              type="text"
              placeholder="الاسم (لو حساب جديد)"
              aria-label="الاسم"
              value={form.displayName}
              onChange={(e) => setForm({ ...form, displayName: e.target.value })}
            />
            <select
              className="field-inline"
              value={form.role}
              aria-label="الدور"
              onChange={(e) => setForm({ ...form, role: e.target.value })}
            >
              <option value="RECEPTION">استقبال</option>
              <option value="DOCTOR">دكتور</option>
              <option value="STAFF">موظف</option>
              {/* A laboratory is the only place that can give this role; the API refuses it everywhere else, so the
                  screen does not offer a choice that would come back as a refusal. */}
              {orgType === 'LABORATORY' && <option value="LABORATORY">فني معمل</option>}
              {memberships?.some((m) => m.role === 'OWNER') && <option value="MANAGER">مدير</option>}
            </select>
            <select
              className="field-inline"
              value={form.branchId}
              aria-label="الفرع"
              onChange={(e) => setForm({ ...form, branchId: e.target.value })}
            >
              <option value="">{form.role === 'RECEPTION' ? 'اختار الفرع' : 'كل الفروع'}</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <input
              className="field-inline"
              type="password"
              placeholder="كلمة مرور مؤقتة (لو حساب جديد)"
              aria-label="كلمة مرور مؤقتة"
              value={form.temporaryPassword}
              onChange={(e) => setForm({ ...form, temporaryPassword: e.target.value })}
            />
            {form.role === 'DOCTOR' && (
              <>
                <select
                  className="field-inline"
                  aria-label="تخصص الدكتور"
                  value={form.specialtyId}
                  onChange={(e) => setForm({ ...form, specialtyId: e.target.value })}
                >
                  <option value="">اختار تخصص الدكتور</option>
                  {specialties.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {sp.nameAr}
                    </option>
                  ))}
                </select>
                <input
                  className="field-inline"
                  dir="ltr"
                  placeholder="رابط صورة الدكتور (اختياري)"
                  aria-label="رابط صورة الدكتور"
                  value={form.photoUrl}
                  onChange={(e) => setForm({ ...form, photoUrl: e.target.value })}
                />
              </>
            )}
            <button type="button" className="btn btn-brand btn-sm" disabled={busy || !form.email.trim()} onClick={() => void addMember()}>
              إضافة للفريق
            </button>
          </div>

          <h2>الأعضاء الحاليين ({arabicDigits(active.length)})</h2>
          {active.length === 0 && <p className="security-note">مفيش أعضاء تانيين لسه.</p>}
          {active.map((m) => (
            <div key={m.id} className="card member-card">
              <div className="member-top">
                <strong>{m.displayName}</strong>
                <span className="member-tag">{ROLE_AR[m.role] ?? m.role}</span>
                <span className="member-tag">{STATUS_AR[m.status] ?? m.status}</span>
              </div>
              <p className="note">
                {m.email ?? m.phone ?? ''} · {m.branchName ?? 'كل الفروع'}
              </p>
              <div className="inline-actions">
                {m.role === 'OWNER' ? (
                  <span className="note">صاحب المنشأة</span>
                ) : (
                  <button type="button" className="btn btn-ghost btn-sm btn-logout" disabled={busy} onClick={() => setStopTarget(m)}>
                    إيقاف الوصول
                  </button>
                )}
              </div>
            </div>
          ))}

          {stopped.length > 0 && (
            <>
              <h2>موقوفين ({arabicDigits(stopped.length)})</h2>
              {stopped.map((m) => (
                <div key={m.id} className="card member-card">
                  <div className="member-top">
                    <strong>{m.displayName}</strong>
                    <span className="member-tag">{ROLE_AR[m.role] ?? m.role}</span>
                    <span className="member-tag">{STATUS_AR[m.status] ?? m.status}</span>
                  </div>
                  <p className="note">{m.email ?? m.phone ?? ''}</p>
                  <div className="inline-actions">
                    <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void setStatus(m, 'ACTIVE')}>
                      رجوع الوصول
                    </button>
                  </div>
                </div>
              ))}
            </>
          )}
        </section>
      )}

      <ConfirmDialog
        open={stopTarget !== null}
        danger
        title={stopTarget ? `إيقاف وصول ${stopTarget.displayName}؟` : ''}
        description="هيخرج من أي جلسة مفتوحة حالًا، ومش هيقدر يدخل تاني لحد ما ترجّع وصوله من نفس الشاشة."
        confirmLabel="أوقف الوصول"
        cancelLabel="سيبها"
        onConfirm={() => {
          const target = stopTarget;
          setStopTarget(null);
          if (target) void setStatus(target, 'REVOKED');
        }}
        onCancel={() => setStopTarget(null)}
      />
    </main>
  );
}
