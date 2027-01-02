'use client';

import SiteHeader from '../_components/SiteHeader';

import { useCallback, useEffect, useRef, useState } from 'react';
import LoginForm from '../_components/LoginForm';
import type { LoginResult } from '../_components/LoginForm';
import { STAFF_RECOVERY } from '../_components/LoginForm';
import ReportsPanel from '../_components/ReportsPanel';
import ReportVisibilityPanel from '../_components/ReportVisibilityPanel';
import HourlyReport from '../_components/HourlyReport';
import PatientReportsPanel from '../_components/PatientReportsPanel';
import PaymentsPanel from '../_components/PaymentsPanel';
import SchedulePanel from '../_components/SchedulePanel';
import PhoneBookingPanel from '../_components/PhoneBookingPanel';
import ServicesPanel from '../_components/ServicesPanel';
import ClinicProfilePanel from '../_components/ClinicProfilePanel';
import FacilityPagePanel from '../_components/FacilityPagePanel';
import NotificationBell from '../_components/NotificationBell';
import TodayPanel from '../_components/TodayPanel';
import ClinicReviewsPanel from '../_components/ClinicReviewsPanel';
import type { StaffNotification } from '../_components/NotificationBell';
import { apiBase } from '../_lib/api-base';
import { whatsappTo } from '../_lib/clinic';
import { apiClient, getCsrfToken, setCsrfToken } from '../_lib/api-client';
import { facilityShape, facilityWord } from '../_lib/facility';
import { PASSWORD_RULE_AR, typedPasswordProblem } from '../_lib/password';
import { BOOKING_STATUS_AR } from '../_lib/labels';
import { arabicDateTime } from '../_lib/digits';
import { doctorName } from '../_lib/names';
import DateField from '../_components/DateField';
import QueueCodePanel from '../_components/QueueCodePanel';
import WaitlistPanel from '../_components/WaitlistPanel';
import QueueDeskPanel from '../_components/QueueDeskPanel';
import ClinicModulesPanel from '../_components/ClinicModulesPanel';
import ClinicWhatsappPanel from '../_components/ClinicWhatsappPanel';
import { useWhatsappTemplates } from '../_lib/whatsapp-client';
import ClinicPhoneNav from '../_components/ClinicPhoneNav';
import LabOrdersPanel from '../_components/LabOrdersPanel';
import BookingCapNotice from '../_components/BookingCapNotice';
import { staffPageTitle } from './page-title';
import { checkSession } from '../_lib/session-check';
import { useConfirm } from '../_lib/use-confirm';

type Membership = {
  organizationId: string;
  branchId: string | null;
  role: string;
  organization: { name: string; type?: string };
  branchName?: string;
};
type Booking = {
  paymentMethod?: string;
  payment?: { status: string } | null;
  id: string;
  publicReference: string;
  patientNameSnapshot: string;
  patientPhoneSnapshot: string;
  status: string;
  mode: string;
  preferredStartAt: string | null;
  confirmedStartAt: string | null;
  operationalNote: string | null;
  branchServiceId: string;
  doctorId?: string | null;
  doctorName?: string | null;
  // The server stamps every booking with its creation time; the list falls back to it when a booking has no slot yet.
  createdAt?: string;
  // Filled in by the desk itself on «كل الفروع»: the branch a row came from, since the list holds several at once.
  branchName?: string;
};
type BranchDoctor = { id: string; fullName: string; specialties: string[] };
type Slot = {
  id: string;
  startsAt: string;
  capacity: number;
  bookedCount: number;
  status: string;
  heldUntil?: string | null;
  holdBookingId?: string | null;
};
const fmt = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' });
const timeOnly = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' });
const csrf = getCsrfToken;

/** The reminder text reception sends on WhatsApp when the platform cannot reach the patient itself. */
const reminderText = (b: Booking) =>
  b.confirmedStartAt
    ? `تذكير بميعادك. رقم الحجز: ${b.publicReference}. الميعاد: ${fmt.format(new Date(b.confirmedStartAt))}.`
    : `حجزك ${b.publicReference} لسه قيد المراجعة، وهنأكدلك الميعاد.`;

const api = apiClient('');

/** The role the API names in capitals, in the words the clinic uses. */
const ROLE_AR: Record<string, string> = { OWNER: 'المالك', MANAGER: 'المدير', DOCTOR: 'دكتور', RECEPTION: 'استقبال', STAFF: 'موظف' };

/**
 * The scope as a person reads it. On a wide screen the picker carries everything: the clinic, the role and the branch.
 * On a phone the Latin parenthetical is the same name twice and the role and branch are not what you switch between,
 * so the picker keeps the Arabic clinic name and the branch gets its own line under it.
 */
/**
 * Where a facility account starts. A clinic starts on its day; a place that sells products rather than takes
 * appointments (a pharmacy, an optics shop) has no day to open, so it starts on its page, where its catalogue lives.
 * A laboratory starts on its incoming requests: its work is a request that has to be answered, and a lab that lands
 * anywhere else has to go looking for the reason it signed in.
 */
function landingView(type: string | undefined): 'today' | 'facility' | 'labInbox' {
  if (type === 'LABORATORY') return 'labInbox';
  return facilityShape(type) === 'PRODUCTS' ? 'facility' : 'today';
}

/**
 * The screens a laboratory does not have. A lab takes no appointments, holds no clinic day, keeps no visit note and
 * has no patient report, so a lab account that opens one of these is shown its own queue instead of an empty screen
 * that reads as «no patients yet». The list is by exception on purpose: a screen added to the panel later belongs to
 * the clinic until someone says otherwise, and the lab never inherits a screen it was not given.
 */
const CLINIC_ONLY_VIEWS = [
  'today',
  'list',
  'reports',
  'patientReports',
  'reportSettings',
  'phone',
  'services',
  'schedule',
  'queue',
  'modules',
  'clinicHome',
  'payments',
];

function scopeLabel(
  m: { organization: { name: string }; role: string; branchId: string | null; branchName?: string | null },
  narrow: boolean,
): string {
  if (narrow) return m.organization.name.replace(/\s*\([^)]*\)\s*$/, '');
  return `${m.organization.name} (${ROLE_AR[m.role] ?? m.role})${m.branchId ? (m.branchName ? ` - ${m.branchName}` : '') : ' - كل الفروع'}`;
}

function PasswordPanel({
  call,
  onDone,
}: {
  call: (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; data: Record<string, unknown> }>;
  onDone: (msg: string) => void;
}) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit() {
    setMsg('');
    const problem = typedPasswordProblem(newPassword);
    if (problem) {
      setMsg(problem);
      return;
    }
    if (newPassword !== confirm) {
      setMsg('تأكيد كلمة المرور مش مطابق.');
      return;
    }
    setBusy(true);
    const r = await call('/auth/change-password', 'POST', { currentPassword, newPassword });
    setBusy(false);
    if (r.ok) {
      setCurrentPassword('');
      setNewPassword('');
      setConfirm('');
      onDone('اتغيرت كلمة المرور. أي جهاز تاني هيسجل خروج.');
    } else setMsg('كلمة المرور الحالية غلط أو حصلت مشكلة. جرّب تاني.');
  }
  return (
    <div className="manage-message">
      <strong>تغيير كلمة المرور</strong>
      <br />
      <input
        type="password"
        aria-label="كلمة المرور الحالية"
        placeholder="كلمة المرور الحالية"
        value={currentPassword}
        onChange={(e) => setCurrentPassword(e.target.value)}
        className="field-inline"
      />
      <br />
      <input
        type="password"
        aria-label="كلمة المرور الجديدة"
        placeholder={`كلمة المرور الجديدة (${PASSWORD_RULE_AR})`}
        value={newPassword}
        onChange={(e) => setNewPassword(e.target.value)}
        className="field-inline"
      />
      <br />
      <input
        type="password"
        aria-label="تأكيد كلمة المرور"
        placeholder="تأكيد كلمة المرور الجديدة"
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        className="field-inline"
      />
      <br />
      <button type="button" disabled={busy} onClick={() => void submit()}>
        حفظ
      </button>
      {msg && <p>{msg}</p>}
    </div>
  );
}

/**
 * The longest the desk waits on the API before the screen stops waiting for it.
 *
 * A cold API or a dropped connection used to leave «لحظة، بنشوف لو إنت داخل بالفعل...» on the login screen for ever: the
 * session was created on the server, the reply never arrived, and the form looked dead until the page was reloaded. Six
 * seconds is longer than a normal answer and shorter than a person's patience: whatever has not answered by then is
 * treated as «no answer», so the form opens and the next attempt can be made.
 */
const API_WAIT_MS = 6000;
const withinWait = <T,>(work: Promise<T>): Promise<T> =>
  Promise.race([work, new Promise<T>((_, reject) => setTimeout(() => reject(new Error('api-timeout')), API_WAIT_MS))]);

export default function StaffPage() {
  const [checking, setChecking] = useState(true);
  const { confirm, dialog } = useConfirm();
  // The platform decides whether the desk may write «تاريخ الميلاد» و«النوع»; the server refuses it either way.
  const [factsOpen, setFactsOpen] = useState(false);
  // «تذكير المتابعة»: the platform switch. The clinic's own switch is the server's answer when the panel asks.
  const [followUpsOpen, setFollowUpsOpen] = useState(false);
  // «مرفقات الزيارة»: the platform switch. The clinic's own switch is the server's answer when the panel asks.
  const [attachmentsOpen, setAttachmentsOpen] = useState(false);
  const [patientCodesOpen, setPatientCodesOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    void fetch(`${apiBase}/public/features`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          d: {
            switches?: { VISIT_BIRTH_FACTS?: boolean; VISIT_FOLLOW_UP?: boolean; VISIT_ATTACHMENTS?: boolean; PATIENT_ACCOUNT?: boolean };
          } | null,
        ) => {
          if (alive) {
            setFactsOpen(d?.switches?.VISIT_BIRTH_FACTS === true);
            setFollowUpsOpen(d?.switches?.VISIT_FOLLOW_UP === true);
            setAttachmentsOpen(d?.switches?.VISIT_ATTACHMENTS === true);
            // «كود للمريض» writes a code the patient signs in with: with the platform's patient accounts closed the call
            // is refused every time, so the desk is not offered the button at all.
            setPatientCodesOpen(d?.switches?.PATIENT_ACCOUNT === true);
          }
        },
      )
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const [memberships, setMemberships] = useState<Membership[] | null>(null);
  // «أنت على باقة …»: the package this place is on, one line and nothing else. It is read once when the account opens,
  // from the stages the panel owns, so renaming a stage or moving a clinic onto another one needs no deploy.
  const [packageNames, setPackageNames] = useState<Record<string, string>>({});
  // Signed in, but attached to no branch: the account exists and there is nothing for it to show. That is its own
  // state, never an empty bookings list and never a failed request.
  const [unlinked, setUnlinked] = useState(false);
  const [scope, setScope] = useState('');
  const [bookings, setBookings] = useState<Booking[]>([]);
  // The list has no data on its first render, which used to draw «مفيش حجوزات لسه» for a moment before the bookings
  // landed. This flag lets the list show the shape of what is coming instead of an answer that is not true yet.
  const [bookingsLoading, setBookingsLoading] = useState(false);
  // The doctors who work in the branch on screen: the list reception hands a visit to.
  const [doctors, setDoctors] = useState<BranchDoctor[]>([]);
  const [status, setStatus] = useState('');
  const [msg, setMsg] = useState('');
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width:700px)');
    const sync = () => setNarrow(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  const [picker, setPicker] = useState<{ booking: Booking; date: string; slots: Slot[] } | null>(null);
  // «واتساب»: the four messages the desk sends, read once for the panel.
  const whatsappTemplates = useWhatsappTemplates();
  const [view, setView] = useState<
    | 'today'
    | 'list'
    | 'reports'
    | 'patientReports'
    | 'reportSettings'
    | 'reviews'
    | 'payments'
    | 'schedule'
    | 'phone'
    | 'services'
    | 'profile'
    | 'facility'
    | 'whatsapp'
    | 'queue'
    | 'modules'
    | 'clinicHome'
    | 'labInbox'
    | 'labWorking'
    | 'labReady'
    | 'password'
  >('today');
  // True while the account is running on a password the platform admin set: the panel asks for its own password.
  const [pwPrompt, setPwPrompt] = useState(false);
  // On a phone the menu shows only the group the desk is working in, and «كل الأدوات» opens the rest. The first screen
  // then belongs to the first booking, not to sixteen buttons; nothing is removed, it is one tap away.
  const [allTools, setAllTools] = useState(false);
  // The bell's own unread count, handed up so the phone's bookings tab can carry the same number the bell does.
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    // Choosing a screen closes «كل الأدوات»: the next look at the menu is the group the desk is now in.
    setAllTools(false);
  }, [view]);
  const navGroupOf: Record<string, 'day' | 'reports' | 'clinic' | 'voice' | 'account' | 'lab'> = {
    labInbox: 'lab',
    labWorking: 'lab',
    labReady: 'lab',
    today: 'day',
    list: 'day',
    phone: 'day',
    reports: 'reports',
    patientReports: 'reports',
    reportSettings: 'reports',
    services: 'clinic',
    schedule: 'clinic',
    profile: 'clinic',
    facility: 'clinic',
    queue: 'clinic',
    modules: 'clinic',
    clinicHome: 'clinic',
    reviews: 'voice',
    payments: 'account',
    password: 'account',
  };
  const activeGroup = navGroupOf[view] ?? 'day';
  // The branch lookup below lands the account on its first branch; it must not take the password screen away from
  // someone the admin just handed a password to.
  const pwPromptRef = useRef(false);
  const [issued, setIssued] = useState<{ ref: string; token: string } | null>(null);
  const [focusBooking, setFocusBooking] = useState('');
  const [branches, setBranches] = useState<{ id: string; name: string; organizationId: string }[]>([]);
  const [panelBranch, setPanelBranch] = useState('');
  // «المعمل»: the place's kind, kept where the first read can see it. A laboratory has no bookings, and asking for them
  // is what put «مقدرناش نحمّل الحجوزات» on a lab's own screen — the API refused, and the panel read the refusal as a
  // broken day rather than as a request it should never have made.
  const membershipsRef = useRef<Membership[] | null>(null);
  membershipsRef.current = memberships;

  const load = useCallback(async (s: string, st: string) => {
    const [org, branch] = s.split('|');
    if (!org || !branch) return;
    // A laboratory keeps no day and no bookings, so it is not asked for them. The three queues load from the lab panel
    // itself, and the request that used to go out here came back refused on every visit.
    const placeIsLab = membershipsRef.current?.find((m) => m.organizationId === org)?.organization.type === 'LABORATORY';
    if (placeIsLab) {
      setBookings([]);
      setDoctors([]);
      setBookingsLoading(false);
      return;
    }
    if (branch === 'ALL') {
      // «كل الفروع»: this membership covers the whole clinic, so the desk's day is every branch's bookings together.
      // The API already treats a membership with no branch as covering every branch of its clinic (listForStaff), so
      // this is a fan-out over the branches the place has, merged in the order the desk reads them.
      setBookingsLoading(true);
      const o = await api(`/organizations/${org}`);
      const list = o.ok ? (o.data as { branches: { id: string; name: string }[] }).branches : [];
      if (!list.length) {
        // A clinic with no branch yet has no bookings to fan out over: the clinic-wide screens are what it has, which
        // is where this choice has always landed.
        setBookings([]);
        if (!pwPromptRef.current) setView('reports');
        return;
      }
      // A few at a time, not all at once: this is the first request a page makes, the database sleeps between
      // visitors, and ten branches fired together would make the desk's first paint the slowest one of the day.
      const perBranch: Booking[][] = [];
      for (let i = 0; i < list.length; i += 5) {
        const chunk = list.slice(i, i + 5);
        perBranch.push(
          ...(await Promise.all(
            chunk.map(async (b) => {
              const r = await api(`/bookings/organizations/${org}/branches/${b.id}${st ? `?status=${st}` : ''}`);
              if (!r.ok) return [];
              return (r.data as { bookings: Booking[] }).bookings.map((row) => ({ ...row, branchName: b.name }));
            }),
          )),
        );
      }
      const when = (row: Booking) => row.confirmedStartAt ?? row.preferredStartAt ?? row.createdAt ?? '';
      setBookings(perBranch.flat().sort((a, b) => when(a).localeCompare(when(b))));
      setBookingsLoading(false);
      setDoctors([]);
      return;
    }
    setBookingsLoading(true);
    const r = await api(`/bookings/organizations/${org}/branches/${branch}${st ? `?status=${st}` : ''}`);
    if (r.ok) setBookings((r.data as { bookings: Booking[] }).bookings);
    else setMsg('مقدرناش نحمّل الحجوزات.');
    setBookingsLoading(false);
    const d = await api(`/organizations/${org}/branches/${branch}/doctors`);
    if (d.ok) setDoctors(d.data as BranchDoctor[]);
  }, []);

  const enter = useCallback(
    (user: { memberships: Membership[]; passwordChangeRequired?: boolean }) => {
      // The admin set this password for them, so the first thing they see is the offer to choose their own.
      if (user.passwordChangeRequired) {
        pwPromptRef.current = true;
        setPwPrompt(true);
        setView('password');
      }
      // Every membership the API gave back is a place this person works: one bound to a branch, or one bound to
      // the clinic as a whole. A clinic-wide membership is «all the branches», not a broken account — the branch
      // lookup below turns it into the clinic's branches and lands on the first of them, exactly as it already did
      // for an owner or a manager. Dropping it here is what told a receptionist who works across the clinic that
      // their account was not linked to any place.
      const ms = user.memberships;
      // A doctor's own page is the doctor's screen: his day, his patients and his numbers, not the desk's booking list.
      if (ms.length > 0 && ms.every((m) => m.role === 'DOCTOR')) {
        try {
          window.location.assign('/staff/me');
          return;
        } catch {
          /* a renderer without navigation still shows the list */
        }
      }
      // The first read runs below, in this same turn: it has to see the memberships that were just set, or it asks for
      // a laboratory's bookings before the panel knows the place is a laboratory.
      membershipsRef.current = ms;
      setMemberships(ms);
      // No branch and no facility to run. Everything below needs a branch, so the panel says the one true thing here
      // instead of rendering an empty list or a request that fails and asks the owner to try again.
      if (ms.length === 0) {
        setUnlinked(true);
        return;
      }
      setUnlinked(false);
      const start = `${ms[0].organizationId}|${ms[0].branchId ?? 'ALL'}`;
      setScope(start);
      // A laboratory opens on its incoming queue, set here and not in an effect after the first paint: until the screen
      // is chosen, the panel below renders the clinic's day and asks for bookings that a laboratory does not have.
      if (!pwPromptRef.current && ms[0]?.organization.type === 'LABORATORY') setView('labInbox');
      void load(start, '');
      // A membership with no branch is the whole clinic, not a broken account. Owners and managers of a whole
      // clinic also get one entry per branch, so they can run schedules, phone bookings and services there.
      // They land on the first branch, because services, hours and the clinic page belong to a branch; «كل الفروع»
      // stays in the picker for the clinic-wide reports.
      void (async () => {
        const extra: Membership[] = [];
        const list: { id: string; name: string; organizationId: string }[] = [];
        for (const m of ms.filter((x) => !x.branchId)) {
          const r = await api(`/organizations/${m.organizationId}`);
          if (!r.ok) continue;
          for (const b of (r.data as { branches: { id: string; name: string }[] }).branches) {
            list.push({ ...b, organizationId: m.organizationId });
            extra.push({ ...m, branchId: b.id, branchName: b.name });
          }
        }
        setBranches(list);
        if (!extra.length) {
          // Nothing to open: the clinic has no branch at all. An owner or a manager still reaches the desk through the
          // clinic itself, which is what the payment and report panels hang off. A receptionist whose only membership
          // is the whole clinic has no branch to land on, and that is the case that really is an unlinked account.
          const reachesClinic = ms.some((m) => m.branchId || ['OWNER', 'MANAGER'].includes(m.role));
          if (!reachesClinic) setUnlinked(true);
          return;
        }
        setMemberships([...ms, ...extra]);
        setPanelBranch((cur) => cur || extra[0].branchId || '');
        if (start.endsWith('|ALL')) {
          // Reception and the doctor work the whole clinic when their membership names no branch: they stay on
          // «كل الفروع» and the day screen shows every branch's bookings. Owners and managers keep landing on the
          // first branch, because services, hours and the clinic page belong to one.
          const deskSeesEveryBranch = ms.some((m) => !m.branchId && ['RECEPTION', 'DOCTOR'].includes(m.role));
          if (deskSeesEveryBranch) {
            setStatus('');
            // The desk's list is the screen that can hold several branches' rows: the day panels below belong to one
            // branch and stay closed while the scope covers them all.
            if (!pwPromptRef.current) setView('list');
            return;
          }
          const landed = `${start.split('|')[0]}|${extra[0].branchId}`;
          setScope((cur) => (cur === start ? landed : cur));
          setStatus('');
          if (!pwPromptRef.current) setView(landingView(ms[0]?.organization.type));
          void load(landed, '');
        }
      })();
    },
    [load],
  );

  // The bell, the booking it opens and the URL that reproduces it: /staff?booking=<id>&org=<org>&branch=<branch>.
  const openBooking = useCallback(
    (item: StaffNotification) => {
      if (!item.bookingId) return;
      const target = item.branchId ? `${item.organizationId}|${item.branchId}` : null;
      setView('list');
      setStatus('');
      setFocusBooking(item.bookingId);
      if (target && memberships?.some((m) => `${m.organizationId}|${m.branchId ?? 'ALL'}` === target)) {
        setScope(target);
        void load(target, '');
      } else if (scope) void load(scope, '');
      if (target)
        window.history.replaceState(
          null,
          '',
          `/staff?booking=${encodeURIComponent(item.bookingId)}&org=${encodeURIComponent(item.organizationId)}&branch=${encodeURIComponent(item.branchId!)}`,
        );
    },
    [load, memberships, scope],
  );

  // A shared or reloaded link opens the same booking the bell would.
  useEffect(() => {
    if (!memberships?.length) return;
    const params = new URLSearchParams(window.location.search);
    const booking = params.get('booking');
    const org = params.get('org');
    const branch = params.get('branch');
    if (!booking || !org || !branch) return;
    const target = `${org}|${branch}`;
    if (!memberships.some((m) => `${m.organizationId}|${m.branchId ?? 'ALL'}` === target)) return;
    setScope(target);
    setStatus('');
    setView('list');
    setFocusBooking(booking);
    void load(target, '');
  }, [memberships, load]);

  // Bring the opened booking into view once the list has it. The guard keeps environments without scrolling
  // (a test renderer, an old browser) from throwing.
  useEffect(() => {
    if (!focusBooking) return;
    const card = document.querySelector(`[data-booking="${focusBooking}"]`);
    if (card && typeof card.scrollIntoView === 'function') card.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [focusBooking, bookings]);

  // Reload or reopen the page: pick the session up again instead of asking for the password.
  //
  // The check runs under a deadline (see _lib/session-check): a request that never answers must not leave a person on
  // «لحظة، بنشوف لو إنت داخل بالفعل...» for ever, so at the deadline the door opens and the form is usable. A late
  // answer still signs them in — the deadline ends the waiting, not the session.
  useEffect(() => {
    let alive = true;

    const stop = checkSession(api('/auth/me'), {
      onAnswer: (r) => {
        if (!alive || !r.ok) return;
        setCsrfToken((r.data as { csrfToken?: string | null }).csrfToken ?? '');
        enter((r.data as { user: { memberships: Membership[] } }).user);
      },
      onSettled: () => {
        if (alive) setChecking(false);
      },
    });

    return () => {
      alive = false;
      stop();
    };
  }, [enter]);

  async function login(identifier: string, password: string): Promise<LoginResult> {
    setMsg('');
    let r: Awaited<ReturnType<typeof api>>;
    try {
      r = await withinWait(api('/auth/login', 'POST', { identifier, password }));
    } catch {
      return { ok: false, status: 0, networkError: true };
    }
    const data = r.data as { csrfToken?: string; user?: { memberships: Membership[] }; totpChallenge?: string } | null;
    if (!r.ok) return { ok: false, status: r.status };
    // The password was accepted and the account wants a code. This door has no code step (the staff API has no second
    // factor at all), so the challenge is handed back instead of being dropped: the form says so out loud rather than
    // swallowing the answer and looking like a button that did nothing.
    if (data?.totpChallenge) return { ok: false, status: r.status, totpChallenge: data.totpChallenge };
    setCsrfToken(data?.csrfToken ?? '');
    enter(data!.user!);
    return { ok: true, status: r.status };
  }
  async function act(b: Booking, action: 'cancel' | 'reissue-token' | 'complete' | 'no-show') {
    const [org, branch] = scope.split('|');
    setMsg('');
    const r = await api(`/bookings/organizations/${org}/branches/${branch}/${b.id}/${action}`, 'POST');
    if (!r.ok) {
      // The same two rules the day screen reports: closing a visit more than an hour early, or closing one that is no
      // longer confirmed. Saying which one saves the desk a call to the platform owner.
      const startsAt = b.confirmedStartAt ? new Date(b.confirmedStartAt).getTime() : null;
      const tooEarly = startsAt !== null && startsAt > Date.now() + 3_600_000;
      if (action === 'complete' || action === 'no-show')
        setMsg(tooEarly ? 'مينفعش تقفل الزيارة قبل ميعادها بأكتر من ساعة.' : 'مينفعش تقفل الزيارة دي؛ الحجز مش مؤكد.');
      else setMsg('مقدرناش نعملها، أو دورك مش بيسمح.');
      return;
    }
    if (action === 'reissue-token') setIssued({ ref: b.publicReference, token: (r.data as { manageToken: string }).manageToken });
    void load(scope, status);
  }
  async function openPicker(b: Booking, date: string) {
    const [org, branch] = scope.split('|');
    setPicker({ booking: b, date, slots: [] });
    if (!date) return;
    const r = await api(`/organizations/${org}/branches/${branch}/services/${b.branchServiceId}/schedule/slots?from=${date}&to=${date}`);
    // A time kept for the person at the front of that day's waiting list is not free for anyone else, but it is free for
    // the booking it is kept for: that is the whole point of keeping it, and this is the screen that confirms them into it.
    if (r.ok)
      setPicker({
        booking: b,
        date,
        slots: (r.data as Slot[]).filter(
          (x) =>
            x.status === 'OPEN' &&
            new Date(x.startsAt) > new Date() &&
            (x.bookedCount < x.capacity || (!!x.holdBookingId && x.holdBookingId === b.id)),
        ),
      });
    else setMsg('مقدرناش نحمّل المواعيد.');
  }
  async function assign(slotId: string) {
    if (!picker) return;
    const [org, branch] = scope.split('|');
    const b = picker.booking;
    const action = b.status === 'PENDING' ? 'confirm' : 'reschedule';
    const r = await api(`/bookings/organizations/${org}/branches/${branch}/${b.id}/${action}`, 'POST', { slotId });
    if (!r.ok) {
      setMsg(r.status === 409 ? 'الميعاد ده مبقاش متاح أو الحجز اتغير. اختار ميعاد تاني.' : 'مقدرناش نعملها، أو دورك مش بيسمح.');
      return;
    }
    setMsg(action === 'confirm' ? 'اتأكد الحجز.' : 'اتغيّر الميعاد.');
    setPicker(null);
    void load(scope, status);
  }
  /** Hands the visit to another doctor of the branch. The appointment itself does not move. */
  async function reassign(b: Booking, doctorId: string) {
    const [org, branch] = scope.split('|');
    setMsg('');
    const r = await api(`/bookings/organizations/${org}/branches/${branch}/${b.id}/doctor`, 'PATCH', { doctorId: doctorId || null });
    if (!r.ok) {
      setMsg(r.status === 409 ? 'الدكتور ده عنده مريض في نفس الميعاد.' : 'مقدرناش نغيّر الدكتور.');
      return;
    }
    void load(scope, status);
  }
  const api2 = useCallback(async (path: string) => {
    const r = await api(path);
    return { ok: r.ok, data: r.data };
  }, []);
  const currentScope = memberships?.find((m) => `${m.organizationId}|${m.branchId ?? 'ALL'}` === scope);
  const isOwner = !!memberships?.some((m) => m.organizationId === scope.split('|')[0] && m.role === 'OWNER' && !m.branchId);
  // A laboratory, a radiology centre and a pharmacy run the same screens as a clinic; the words follow the place.
  const placeType = memberships?.find((m) => m.organizationId === scope.split('|')[0])?.organization.type;
  const placeWord = facilityWord(placeType);
  // A place that sells products does not book slots: its own tab is the catalogue, and the services tab is the
  // appointment-based side it may or may not use.
  const servicesTabWord = facilityShape(placeType) === 'PRODUCTS' ? 'خدمات بمواعيد' : 'الخدمات والأسعار';
  // Patient reports are a clinic's work: a pharmacy or a lab opens the tab and the API refuses it, which reads as a
  // broken screen. The place that sells products or runs tests is not offered it.
  const patientReportsHere = !['PRODUCTS', 'TESTS'].includes(facilityShape(placeType));
  // «المعمل»: the place's kind decides the screens, and the role decides how much of them. A lab's owner and manager
  // also edit the catalogue and the page; the lab's own role works the queues and reads the catalogue. Neither sees a
  // patient report or a visit note — the API refuses them, so the panel does not offer them.
  const isLab = placeType === 'LABORATORY';
  const orgRole = memberships?.find((m) => m.organizationId === scope.split('|')[0] && !m.branchId)?.role ?? currentScope?.role;
  const canWorkLab = !!memberships?.some(
    (m) => m.organizationId === scope.split('|')[0] && ['OWNER', 'MANAGER', 'LABORATORY'].includes(m.role),
  );
  const [labCounts, setLabCounts] = useState<Record<string, number>>({ REQUESTED: 0, IN_PROGRESS: 0, READY: 0 });
  // The title names the screen you are on. It used to read «الحجوزات» over every screen, including a pharmacy's
  // products page, which is the same kind of untrue label as an empty list on an unlinked account.
  // The heading lives in its own function: a missing case here used to put the password screen's title over the
  // report switches, the door code and the patient reviews, and the switch there now fails the build instead.
  const pageTitle = staffPageTitle(view, { place: placeWord, services: servicesTabWord });
  // The one rule that keeps a laboratory out of a clinic's screens: whatever landed it there — an old link, the reports
  // fallback for a place with no branch, a scope switch — it is put back on its own queue instead of being shown an
  // empty day it has no use for.
  useEffect(() => {
    if (!isLab) return;
    if (CLINIC_ONLY_VIEWS.includes(view)) setView('labInbox');
  }, [isLab, view]);
  // One read, once the account is open: the name of the package behind each place this person belongs to.
  useEffect(() => {
    if (!memberships || !memberships.length) return;
    let alive = true;
    void (async () => {
      try {
        const r = await api('/plan-stages/mine');
        if (!alive || !r.ok) return;
        const list =
          (r.data as { stages?: Array<{ organizationId: string; stageNameAr: string; priceText?: string | null }> }).stages ?? [];
        // The package name and its price come from the same read, so the line on the account cannot say one thing while
        // the signup page says another. A price the owner has not published arrives as null, and the line stops at the name.
        setPackageNames(
          Object.fromEntries(
            list.map((row) => [row.organizationId, row.priceText ? `${row.stageNameAr} · ${row.priceText}` : row.stageNameAr]),
          ),
        );
      } catch {
        /* offline: the line simply does not show */
      }
    })();
    return () => {
      alive = false;
    };
  }, [memberships]);

  const api3 = useCallback(
    (path: string, method?: string, body?: unknown, signal?: AbortSignal) => api(path, method, body, undefined, signal),
    [],
  );
  const clinicWide = scope.endsWith('|ALL');
  const canBook = !!memberships?.some(
    (m) => m.organizationId === scope.split('|')[0] && ['OWNER', 'MANAGER', 'RECEPTION'].includes(m.role),
  );
  const canManage = !!memberships?.some((m) => m.organizationId === scope.split('|')[0] && ['OWNER', 'MANAGER'].includes(m.role));
  // Services, hours, the clinic page and phone bookings belong to a branch. A clinic-wide member picks which branch here.
  const orgBranches = branches.filter((b) => b.organizationId === scope.split('|')[0]);
  const branchPanel = ['services', 'schedule', 'profile', 'facility', 'phone', 'labInbox', 'labWorking', 'labReady'].includes(view);
  const panelBranchId = clinicWide ? panelBranch : scope.split('|')[1];
  // The code at the door belongs to a real branch: on the clinic-wide scope the first branch of the place is the one
  // whose door the code goes on, and a place with no branch yet gets no code.
  const queueBranchId = clinicWide ? (orgBranches[0]?.id ?? '') : (scope.split('|')[1] ?? '');
  function pickScope(value: string) {
    setScope(value);
    const [org, branch] = value.split('|');
    if (branch === 'ALL') {
      setPanelBranch(branches.find((b) => b.organizationId === org)?.id ?? '');
      // The desk that works every branch reads the bookings list; an owner or a manager picking the whole clinic is
      // after the clinic-wide reports, which is where this choice has always landed them.
      const deskCoversEveryBranch = !!memberships?.some(
        (m) => m.organizationId === org && !m.branchId && ['RECEPTION', 'DOCTOR'].includes(m.role),
      );
      setView(deskCoversEveryBranch ? 'list' : 'reports');
    }
    void load(value, status);
  }
  async function logout() {
    await api('/auth/logout', 'POST');
    setCsrfToken('');
    setMemberships(null);
    setBookings([]);
    setIssued(null);
    setBranches([]);
    setPanelBranch('');
    setPwPrompt(false);
    setUnlinked(false);
    pwPromptRef.current = false;
  }

  return (
    <main className="shell manage-page staff-page">
      <SiteHeader nav="none" cta={false}>
        {memberships && (
          <NotificationBell call={api3} organizationId={scope.split('|')[0] || undefined} onOpen={openBooking} onUnreadChange={setUnread} />
        )}
      </SiteHeader>
      {!memberships ? (
        <LoginForm
          title="دخول الموظفين"
          idLabel="البريد الإلكتروني أو رقم الموبايل"
          idKind="identifier"
          submit={login}
          checking={checking}
          intro="للعيادات والمعامل والصيدليات: ادخل بالحساب اللي المدير عملهولك."
          recovery={STAFF_RECOVERY}
          recoveryLink={
            <p className="security-note">
              مكان جديد؟ <a href="/register-clinic">سجّل عيادتك أو معملك أو صيدليتك</a>.
            </p>
          }
          footer={msg ? <p className="manage-message">{msg}</p> : undefined}
        />
      ) : unlinked ? (
        <section className="results-head page-head" data-account-unlinked>
          {/* One state, one truth. This account cannot see bookings or reports until it is linked, so it is not shown an
          empty list that reads as «no patients yet», nor a request that fails and asks it to try again. */}
          <div className="empty-state" role="status">
            <h2>الحساب مش مربوط بأي مكان</h2>
            <p>الحساب ده مسجل، لكنه مش مربوط بفرع مكان على ميعاد، فمفيش حجوزات ولا تقارير تخصه لحد ما يتم الربط.</p>
            <p>
              الربط بيتعمل من إدارة ميعاد: ابعت البريد أو رقم الموبايل اللي بتدخل بيه من <a href="/contact">صفحة التواصل</a>، وهنربطك بفرع
              المكان.
            </p>
            <p className="note">
              لو المكان نفسه لسه مش مسجل على ميعاد: <a href="/register-clinic">سجّل مكانك</a>.
            </p>
            <p>
              <button type="button" className="btn btn-ghost" onClick={() => void logout()}>
                خروج
              </button>
            </p>
          </div>
          {pwPrompt && (
            <PasswordPanel
              call={api3}
              onDone={(m) => {
                pwPromptRef.current = false;
                setPwPrompt(false);
                setMsg(m);
              }}
            />
          )}
          {msg && <p className="manage-message">{msg}</p>}
        </section>
      ) : (
        <section className="results-head page-head">
          {/* The title, the plan line and the branch picker are the first row of the same column the cards sit in, so
              they share one wrapper and one width: on a desk screen that column is centred against the list, and a
              title left at the page's own width would start somewhere else than the cards under it. */}
          <div className="staff-head">
            <h1>{pageTitle}</h1>
            {packageNames[scope.split('|')[0]] && (
              <p className="note" data-package-line>
                أنت على باقة {packageNames[scope.split('|')[0]]}.
              </p>
            )}
            <BookingCapNotice call={api3} organizationId={scope.split('|')[0]} />
            <div className="scope-row">
              <select
                value={scope}
                onChange={(e) => pickScope(e.target.value)}
                title={memberships.map((m) => `${m.organization.name} (${ROLE_AR[m.role] ?? m.role})`).join(' / ')}
              >
                {memberships.map((m) => (
                  <option key={`${m.organizationId}${m.branchId}${m.role}`} value={`${m.organizationId}|${m.branchId ?? 'ALL'}`}>
                    {scopeLabel(m, narrow)}
                  </option>
                ))}
              </select>
              {narrow && currentScope && <p className="scope-branch">{currentScope.branchName || 'كل الفروع'}</p>}
            </div>
          </div>
          {/* One screen, five jobs. The desk's day, its reports, the clinic's own settings, how it looks to a patient
              outside, and the account: the same grouping the admin panel uses, so a person who runs one of them is not
              reading sixteen buttons of equal weight. The open screen is the only coloured one. */}
          <div className="staff-body">
            <nav className="staff-nav" aria-label="أقسام لوحة الاستقبال" data-all-tools={allTools ? 'true' : 'false'}>
              {/* On a phone this is the one control above the groups: it shows the other four without leaving the screen. */}
              <button type="button" className="staff-nav-toggle" aria-expanded={allTools} onClick={() => setAllTools((open) => !open)}>
                {allTools ? 'أقل الأدوات' : 'كل الأدوات'}
              </button>
              {/* «المعمل»: three queues and the catalogue. The work is a request that moves from one list to the next,
                  so the groups the clinic reads are not drawn at all — a lab offered «مواعيد النهاردة» is being told to
                  look for something it does not have. */}
              {isLab && (
                <div className="staff-nav-group is-active">
                  <h3>المعمل</h3>
                  <div className="chips">
                    <button
                      type="button"
                      className="chip"
                      aria-pressed={view === 'labInbox'}
                      onClick={() => {
                        setView('labInbox');
                        setMsg('');
                      }}
                    >
                      طلبات واردة
                      {labCounts.REQUESTED ? ` (${labCounts.REQUESTED})` : ''}
                    </button>
                    <button
                      type="button"
                      className="chip"
                      aria-pressed={view === 'labWorking'}
                      onClick={() => {
                        setView('labWorking');
                        setMsg('');
                      }}
                    >
                      شغال عليها
                      {labCounts.IN_PROGRESS ? ` (${labCounts.IN_PROGRESS})` : ''}
                    </button>
                    <button
                      type="button"
                      className="chip"
                      aria-pressed={view === 'labReady'}
                      onClick={() => {
                        setView('labReady');
                        setMsg('');
                      }}
                    >
                      جاهزة للتسليم
                      {labCounts.READY ? ` (${labCounts.READY})` : ''}
                    </button>
                    {canManage && (
                      <button
                        type="button"
                        className="chip"
                        aria-pressed={view === 'facility'}
                        onClick={() => setView(view === 'facility' ? 'labInbox' : 'facility')}
                      >
                        التحاليل والأسعار
                      </button>
                    )}
                    {canManage && (
                      <button
                        type="button"
                        className="chip"
                        aria-pressed={view === 'profile'}
                        onClick={() => setView(view === 'profile' ? 'labInbox' : 'profile')}
                      >
                        بيانات المعمل
                      </button>
                    )}
                  </div>
                  <p className="staff-nav-note">
                    «طلبات واردة» طلبات جديدة محتاجة تتدخل الشغل. «شغال عليها» العينات اللي النتيجة لسه. «جاهزة للتسليم» نتائج مستنية
                    صاحبها. {canManage ? '«التحاليل والأسعار» كتالوج المعمل وصفحته.' : ''}
                  </p>
                </div>
              )}

              {/* A laboratory has no day and no bookings, so this group is not drawn for it. `hidden` was not enough:
                  the panel's own stylesheet shows every group while «كل الأدوات» is open, so the attribute lost and a
                  lab read «مواعيد النهاردة» and «كل الحجوزات» under its queues. */}
              {!isLab && (
                <div className="staff-nav-group is-active">
                  <h3>النهاردة</h3>
                  <div className="chips">
                    <button
                      type="button"
                      className="chip"
                      aria-pressed={view === 'today'}
                      onClick={() => {
                        setView('today');
                        setMsg('');
                      }}
                    >
                      مواعيد النهاردة
                    </button>
                    <button
                      type="button"
                      className="chip"
                      aria-pressed={view === 'list'}
                      onClick={() => {
                        setView('list');
                        setMsg('');
                      }}
                    >
                      كل الحجوزات
                    </button>
                    {canBook && (
                      <button
                        type="button"
                        className="chip"
                        aria-pressed={view === 'phone'}
                        onClick={() => setView(view === 'phone' ? 'list' : 'phone')}
                      >
                        حجز بالتليفون
                      </button>
                    )}
                  </div>
                  <p className="staff-nav-note">
                    «مواعيد النهاردة» طابور اليوم. «كل الحجوزات» بحث بالتاريخ والحالة. «حجز بالتليفون» لمريض بيتصل.
                  </p>
                </div>
              )}

              {canManage && !isLab && (
                <div className={activeGroup === 'reports' ? 'staff-nav-group is-active' : 'staff-nav-group'}>
                  <h3>التقارير</h3>
                  <div className="chips">
                    <button
                      type="button"
                      className="chip"
                      aria-pressed={view === 'reports'}
                      onClick={() => setView(view === 'reports' ? 'list' : 'reports')}
                    >
                      التقارير والإحصائيات
                    </button>
                    {patientReportsHere && (
                      <button
                        type="button"
                        className="chip"
                        aria-pressed={view === 'patientReports'}
                        onClick={() => setView(view === 'patientReports' ? 'list' : 'patientReports')}
                      >
                        تقارير المرضى
                      </button>
                    )}
                    <button
                      type="button"
                      className="chip"
                      aria-pressed={view === 'reportSettings'}
                      onClick={() => setView(view === 'reportSettings' ? 'list' : 'reportSettings')}
                    >
                      التقارير اللي تظهر ليا
                    </button>
                  </div>
                </div>
              )}

              {canManage && !isLab && (
                <div className={activeGroup === 'clinic' ? 'staff-nav-group is-active' : 'staff-nav-group'}>
                  <h3>العيادة</h3>
                  <div className="chips">
                    <button
                      type="button"
                      className="chip"
                      aria-pressed={view === 'services'}
                      onClick={() => setView(view === 'services' ? 'list' : 'services')}
                    >
                      {servicesTabWord}
                    </button>
                    <button
                      type="button"
                      className="chip"
                      aria-pressed={view === 'schedule'}
                      onClick={() => setView(view === 'schedule' ? 'list' : 'schedule')}
                    >
                      مواعيد العمل
                    </button>
                    <button
                      type="button"
                      className="chip"
                      aria-pressed={view === 'profile'}
                      onClick={() => setView(view === 'profile' ? 'list' : 'profile')}
                    >
                      بيانات {placeWord}
                    </button>
                    <button
                      type="button"
                      className="chip"
                      aria-pressed={view === 'facility'}
                      onClick={() => setView(view === 'facility' ? 'list' : 'facility')}
                    >
                      صفحة المكان
                    </button>
                    <button
                      type="button"
                      className="chip"
                      aria-pressed={view === 'whatsapp'}
                      onClick={() => setView(view === 'whatsapp' ? 'list' : 'whatsapp')}
                    >
                      واتساب
                    </button>
                    <button
                      type="button"
                      className="chip"
                      aria-pressed={view === 'queue'}
                      onClick={() => setView(view === 'queue' ? 'list' : 'queue')}
                    >
                      الطابور الحي
                    </button>
                    <button
                      type="button"
                      className="chip"
                      aria-pressed={view === 'modules'}
                      onClick={() => setView(view === 'modules' ? 'list' : 'modules')}
                    >
                      وحدات العيادة
                    </button>
                  </div>
                </div>
              )}

              {canManage && (
                <div className={activeGroup === 'voice' ? 'staff-nav-group is-active' : 'staff-nav-group'}>
                  <h3>الظهور والسمعة</h3>
                  <div className="chips">
                    <a className="chip" href="/staff/seo">
                      ظهورك على جوجل
                    </a>
                    <button
                      type="button"
                      className="chip"
                      aria-pressed={view === 'reviews'}
                      onClick={() => setView(view === 'reviews' ? 'list' : 'reviews')}
                    >
                      تقييمات المرضى
                    </button>
                  </div>
                </div>
              )}

              <div className={activeGroup === 'account' ? 'staff-nav-group is-active' : 'staff-nav-group'}>
                <h3>الفريق والحساب</h3>
                <div className="chips">
                  {canManage && (
                    <a className="chip" href="/staff/team">
                      فريق العمل
                    </a>
                  )}
                  {isOwner && !isLab && (
                    <button
                      type="button"
                      className="chip"
                      aria-pressed={view === 'payments'}
                      onClick={() => setView(view === 'payments' ? 'list' : 'payments')}
                    >
                      الدفع الأونلاين
                    </button>
                  )}
                  {memberships?.some((m) => m.role === 'DOCTOR') && (
                    <a className="chip" href="/staff/me">
                      صفحتي
                    </a>
                  )}
                  <button
                    type="button"
                    className="chip"
                    aria-pressed={view === 'password'}
                    onClick={() => setView(view === 'password' ? 'list' : 'password')}
                  >
                    كلمة المرور
                  </button>
                  <button type="button" className="danger-button" onClick={() => void logout()}>
                    خروج
                  </button>
                </div>
              </div>
            </nav>

            <div className="staff-main">
              {/* The status filter belongs to «كل الحجوزات»: on the day screen it would sit there doing nothing. */}
              {view === 'list' && (
                <div className="staff-filter">
                  <select
                    value={status}
                    aria-label="كل الحالات"
                    onChange={(e) => {
                      setStatus(e.target.value);
                      void load(scope, e.target.value);
                    }}
                  >
                    <option value="">كل الحالات</option>
                    <option value="PENDING">قيد المراجعة</option>
                    <option value="CONFIRMED">مؤكد</option>
                    <option value="CANCELLED">ملغي</option>
                    <option value="EXPIRED">منتهي</option>
                    <option value="COMPLETED">تمت الزيارة</option>
                    <option value="NO_SHOW">لم يحضر</option>
                  </select>
                </div>
              )}
              {msg && <p className="manage-message">{msg}</p>}
              {pwPrompt && (
                <p className="manage-message">
                  <strong>كلمة المرور اللي بتدخل بيه اتعملت لك من إدارة ميعاد.</strong> اختار كلمة مرور خاصة بيك من «كلمة المرور» عشان يبقى
                  الحساب ليك لوحدك.
                </p>
              )}
              {picker && (
                <div className="manage-message">
                  <strong>اختار ميعاد لـ {picker.booking.patientNameSnapshot}</strong>
                  <br />
                  <DateField ariaLabel="اليوم" value={picker.date} onChange={(v) => void openPicker(picker.booking, v)} />
                  {picker.date &&
                    (picker.slots.length ? (
                      picker.slots.map((sl) => (
                        <button key={sl.id} type="button" className="field-inline" onClick={() => void assign(sl.id)}>
                          {timeOnly.format(new Date(sl.startsAt))}
                          {sl.holdBookingId === picker.booking.id ? ' · محجوز مؤقتًا لصاحب قايمة الانتظار' : ''}
                        </button>
                      ))
                    ) : (
                      <p>مفيش مواعيد فاضية في اليوم ده.</p>
                    ))}
                  <button type="button" className="field-inline" onClick={() => setPicker(null)}>
                    إغلاق
                  </button>
                </div>
              )}
              {issued && (
                <p className="manage-message">
                  رمز جديد للحجز {issued.ref}: <strong dir="ltr">{issued.token}</strong> (يظهر مرة واحدة، ابعته للمريض).
                </p>
              )}
              {clinicWide &&
                branchPanel &&
                (orgBranches.length ? (
                  <div className="manage-message">
                    <label>
                      الفرع اللي بتشتغل عليه:{' '}
                      <select aria-label="الفرع" value={panelBranch} onChange={(e) => setPanelBranch(e.target.value)}>
                        {orgBranches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                ) : (
                  <p className="manage-message">
                    المكان ملوش فروع لسه. لازم يبقى فيه فرع قبل ما تنشر خدمات أو مواعيد. اطلب من إدارة ميعاد تضيف فرع.
                  </p>
                ))}
              {!isLab && view === 'today' && panelBranchId && !clinicWide ? (
                <TodayPanel
                  call={api3}
                  organizationId={scope.split('|')[0]}
                  branchId={panelBranchId}
                  canConfirm={canBook}
                  factsOpen={factsOpen}
                  followUpsOpen={followUpsOpen}
                  attachmentsOpen={attachmentsOpen}
                  patientCodesOpen={patientCodesOpen}
                  clinicName={memberships.find((m) => m.organizationId === scope.split('|')[0])?.organization.name ?? ''}
                  whatsapp={whatsappTemplates}
                  onChanged={() => void load(scope, status)}
                />
              ) : null}
              {(view === 'labInbox' || view === 'labWorking' || view === 'labReady') && canWorkLab && panelBranchId ? (
                <LabOrdersPanel
                  call={api3}
                  organizationId={scope.split('|')[0]}
                  branchId={panelBranchId}
                  queue={view === 'labInbox' ? 'REQUESTED' : view === 'labWorking' ? 'IN_PROGRESS' : 'READY'}
                  onCounts={setLabCounts}
                />
              ) : null}
              {!isLab && view === 'today' && panelBranchId && !clinicWide ? (
                <WaitlistPanel
                  call={api3}
                  organizationId={scope.split('|')[0]}
                  branchId={panelBranchId}
                  onChanged={() => void load(scope, status)}
                />
              ) : null}
              {view === 'services' && canManage && panelBranchId ? (
                <ServicesPanel call={api3} organizationId={scope.split('|')[0]} branchId={panelBranchId} />
              ) : null}
              {view === 'phone' && canBook && panelBranchId ? (
                <PhoneBookingPanel
                  call={api3}
                  organizationId={scope.split('|')[0]}
                  branchId={panelBranchId}
                  onDone={() => {
                    if (!clinicWide) void load(scope, status);
                  }}
                />
              ) : null}
              {view === 'schedule' && canManage && panelBranchId ? (
                <SchedulePanel call={api3} organizationId={scope.split('|')[0]} branchId={panelBranchId} placeWord={placeWord} />
              ) : null}
              {view === 'profile' && canManage && panelBranchId ? (
                <ClinicProfilePanel call={api3} organizationId={scope.split('|')[0]} branchId={panelBranchId} placeWord={placeWord} />
              ) : null}
              {view === 'whatsapp' && canManage && panelBranchId ? (
                <ClinicWhatsappPanel call={api3} organizationId={scope.split('|')[0]} branchId={panelBranchId} placeWord={placeWord} />
              ) : null}
              {view === 'facility' && canManage && panelBranchId ? (
                <FacilityPagePanel
                  call={api3}
                  organizationId={scope.split('|')[0]}
                  branchId={panelBranchId}
                  lab={isLab}
                  title={isLab ? 'التحاليل والأسعار وصفحة المعمل' : undefined}
                />
              ) : null}
              {view === 'payments' && isOwner ? <PaymentsPanel call={api3} organizationId={scope.split('|')[0]} /> : null}
              {view === 'reviews' && canManage ? <ClinicReviewsPanel call={api3} organizationId={scope.split('|')[0]} /> : null}
              {view === 'reports' ? (
                <ReportsPanel
                  load={api2}
                  switchesPath={`/api/v1/bookings/organizations/${scope.split('|')[0]}/report-switches`}
                  base={
                    clinicWide
                      ? `/bookings/organizations/${scope.split('|')[0]}`
                      : `/bookings/organizations/${scope.split('|')[0]}/branches/${scope.split('|')[1]}`
                  }
                />
              ) : null}
              {view === 'reportSettings' && canManage ? (
                <ReportVisibilityPanel organizationId={scope.split('|')[0]} canEdit={canManage} />
              ) : null}
              {view === 'modules' && canManage && panelBranchId ? (
                <ClinicModulesPanel call={api3} organizationId={scope.split('|')[0]} branchId={panelBranchId} />
              ) : null}
              {view === 'queue' && canManage && queueBranchId ? (
                <>
                  <QueueDeskPanel
                    call={api3}
                    organizationId={scope.split('|')[0]}
                    branchId={queueBranchId}
                    onChanged={() => {
                      if (!clinicWide) void load(scope, status);
                    }}
                  />
                  <QueueCodePanel branchId={queueBranchId} />
                </>
              ) : null}
              {view === 'patientReports' && canManage && patientReportsHere ? (
                <PatientReportsPanel
                  load={api2}
                  base={
                    clinicWide
                      ? `/bookings/organizations/${scope.split('|')[0]}/reports`
                      : `/bookings/organizations/${scope.split('|')[0]}/branches/${scope.split('|')[1]}/reports`
                  }
                  tagsPath={`/bookings/organizations/${scope.split('|')[0]}/diagnosis-tags`}
                />
              ) : null}
              {view === 'reports' ? (
                <HourlyReport
                  load={api2}
                  base={
                    clinicWide
                      ? `/bookings/organizations/${scope.split('|')[0]}/reports`
                      : `/bookings/organizations/${scope.split('|')[0]}/branches/${scope.split('|')[1]}/reports`
                  }
                />
              ) : null}
              {view === 'password' ? (
                <>
                  {pwPrompt && (
                    <p className="manage-message">
                      اكتب كلمة المرور اللي استلمتها من الإدارة في خانة «الحالية»، وكلمة المرور الجديدة مرتين.
                    </p>
                  )}
                  <PasswordPanel
                    call={api3}
                    onDone={(m) => {
                      pwPromptRef.current = false;
                      setPwPrompt(false);
                      setMsg(m);
                    }}
                  />
                </>
              ) : null}
              {view === 'list' && (
                <div className="results-list bookings-list">
                  {bookingsLoading && bookings.length === 0 ? (
                    <div aria-busy="true" role="status" aria-label="جاري تحميل الحجوزات" data-skeleton="staff-bookings">
                      {[0, 1, 2].map((i) => (
                        <article className="card booking-card" key={i}>
                          <span className="skeleton-line is-mid" />
                          <span className="skeleton-line is-short" style={{ marginTop: 10 }} />
                          <span className="skeleton-line" style={{ marginTop: 6 }} />
                        </article>
                      ))}
                    </div>
                  ) : bookings.length ? (
                    bookings.map((b) => (
                      <article
                        className={`card booking-card${focusBooking === b.id ? ' result-card-focus' : ''}`}
                        key={b.id}
                        data-booking={b.id}
                      >
                        <div className="booking-head">
                          <strong>{b.patientNameSnapshot}</strong>
                          <span className="member-tag">{BOOKING_STATUS_AR[b.status] ?? b.status}</span>
                          <span className="member-tag">
                            {b.paymentMethod === 'ONLINE'
                              ? b.payment?.status === 'PAID'
                                ? 'مدفوع أونلاين'
                                : b.payment?.status === 'REFUND_DUE'
                                  ? 'مستحق رد المبلغ'
                                  : 'أونلاين: لسه ما اتدفعش'
                              : 'كاش في العيادة'}
                          </span>
                        </div>
                        <div className="booking-lines">
                          <p className="note ltr-inline" dir="ltr">
                            {b.patientPhoneSnapshot} · {b.publicReference}
                          </p>
                          <p className="note">
                            {b.confirmedStartAt
                              ? `الميعاد: ${arabicDateTime(b.confirmedStartAt)}`
                              : b.preferredStartAt
                                ? `الوقت المفضل: ${arabicDateTime(b.preferredStartAt)}`
                                : ''}
                          </p>
                          <p className="note">الدكتور: {b.doctorName ? `د. ${doctorName(b.doctorName)}` : 'لسه مش محدد'}</p>
                          {/* On «كل الفروع» the rows of several branches sit in one list: the branch is what tells
                              them apart. A membership bound to one branch never draws this line. */}
                          {b.branchName && (
                            <p className="note" data-booking-branch>
                              الفرع: {b.branchName}
                            </p>
                          )}
                        </div>
                        {canBook && ['PENDING', 'CONFIRMED'].includes(b.status) && doctors.length > 0 && (
                          <div className="inline-actions">
                            <label className="note" htmlFor={`doctor-${b.id}`}>
                              حوّل الحجز لدكتور
                            </label>
                            <select
                              id={`doctor-${b.id}`}
                              className="field-inline"
                              aria-label={`طبيب الحجز ${b.publicReference}`}
                              value={b.doctorId ?? ''}
                              onChange={(e) => void reassign(b, e.target.value)}
                            >
                              <option value="">بدون دكتور</option>
                              {doctors.map((d) => (
                                <option key={d.id} value={d.id}>
                                  د. {doctorName(d.fullName)}
                                  {d.specialties.length ? ` - ${d.specialties.join('، ')}` : ''}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                        {['PENDING', 'CONFIRMED'].includes(b.status) && (
                          <div className="inline-actions booking-actions">
                            <a
                              className="chip"
                              href={whatsappTo(b.patientPhoneSnapshot, reminderText(b))}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              واتساب للمريض
                            </a>
                            {(b.mode === 'REQUEST' && b.status === 'PENDING') || b.status === 'CONFIRMED' ? (
                              <button type="button" onClick={() => void openPicker(b, '')}>
                                {b.status === 'PENDING' ? 'تأكيد' : 'تغيير الميعاد'}
                              </button>
                            ) : null}
                            <button type="button" onClick={() => void act(b, 'reissue-token')}>
                              رمز إدارة جديد
                            </button>
                            {b.status === 'CONFIRMED' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    confirm({
                                      title: `تأكيد إن زيارة ${b.patientNameSnapshot} خلصت؟`,
                                      description: 'الزيارة هتتقفل وتنزل في تقارير العيادة، ومش هترجع مفتوحة تاني.',
                                      confirmLabel: 'أيوة، خلصت',
                                      cancelLabel: 'سيبها',
                                      onConfirm: () => act(b, 'complete'),
                                    })
                                  }
                                >
                                  خلصت
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    confirm({
                                      title: `تسجيل إن ${b.patientNameSnapshot} ماحضرش؟`,
                                      description: 'الحجز هيتسجل غياب، ودوره هيمشي للي بعده.',
                                      confirmLabel: 'أيوة، ماحضرش',
                                      cancelLabel: 'سيبها',
                                      danger: true,
                                      onConfirm: () => act(b, 'no-show'),
                                    })
                                  }
                                >
                                  مجاش
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm btn-logout"
                              onClick={() =>
                                confirm({
                                  title: `إلغاء الحجز ${b.publicReference}؟`,
                                  description: 'الميعاد هيفضى، والمريض محتاج يعرف إن حجزه اتلغى.',
                                  confirmLabel: 'أيوة، الغيه',
                                  cancelLabel: 'سيبها',
                                  danger: true,
                                  onConfirm: () => act(b, 'cancel'),
                                })
                              }
                            >
                              إلغاء
                            </button>
                          </div>
                        )}
                      </article>
                    ))
                  ) : (
                    <div className="empty-state">
                      {clinicWide ? (
                        <>
                          <h2>اختار فرع</h2>
                          <p>عرض كل الفروع بيظهر في التقارير. اختار فرع من القائمة اللي فوق عشان تشوف حجوزاته.</p>
                        </>
                      ) : (
                        <>
                          <h2>{status ? 'مفيش حجوزات بالحالة دي' : 'مفيش حجوزات لسه'}</h2>
                          <p>{status ? 'جرّب تختار "كل الحالات" من القائمة اللي فوق.' : 'أول ما مريض يحجز هتلاقي الحجز هنا.'}</p>
                          {!status && canManage && !clinicWide && (
                            <p>
                              <strong>عشان المرضى يقدروا يحجزوا:</strong> 1) ضيف خدمة (الخدمات) 2) استنى الإدارة تفعّلها 3) حدد مواعيد العمل
                              (المواعيد). تقدر كمان تسجل حجز تليفون بنفسك من "حجز تليفون".
                            </p>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
              {/* The phone's own navigation: five tabs at the bottom, and «المزيد» as a sheet. It draws nothing on a
                  wide screen, where the side list above is the navigation. */}
              <ClinicPhoneNav
                view={view}
                unread={unread}
                canManage={canManage}
                isOwner={isOwner}
                hasDoctor={!!memberships?.some((m) => m.role === 'DOCTOR')}
                placeWord={placeWord}
                servicesTabWord={servicesTabWord}
                lab={isLab}
                labCounts={labCounts}
                onView={(next) => {
                  setView(next as typeof view);
                  setMsg('');
                }}
                onLogout={() => void logout()}
              />
            </div>
          </div>
        </section>
      )}
      {dialog}
    </main>
  );
}
