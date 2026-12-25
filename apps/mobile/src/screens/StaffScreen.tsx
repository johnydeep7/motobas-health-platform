import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, FlatList, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  Membership,
  orgBranches,
  setTokens,
  staffAction,
  staffChangePassword,
  staffList,
  staffLogin,
  staffNotificationCount,
  staffReport,
  staffLogout,
  staffSlots,
  StaffBooking,
  StaffSlot,
} from '../api';
import { clearStaff, loadStaff, saveStaff, StaffSession } from '../storage';
import { registerForPush } from '../push';
import DoctorScreen from './DoctorScreen';
import AccountScreen from './AccountScreen';
import NotificationsScreen from './NotificationsScreen';
import ReportsView from './ReportsView';
import { PhoneBooking, ScheduleEditor } from './ManageScreen';
import OwnerPaymentsScreen from './OwnerPaymentsScreen';
import { LoginField, LoginScaffold, LoginSubmit, RevealToggle, STAFF_RECOVERY } from '../login';
import {
  Btn,
  Card,
  Chip,
  EmptyState,
  Field,
  Loading,
  Notice,
  T,
  arNum,
  colors,
  fmtDateTime,
  fmtTime,
  font,
  nextDays,
  shape,
  space,
  statusAr,
  type,
} from '../ui';

const cairoDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });

/**
 * A membership with no branch is the whole clinic, not a broken account: the owner created together with the clinic,
 * or a receptionist or doctor added for all branches. Services, hours and phone booking belong to a branch, so each
 * of those memberships becomes one entry per branch and the person lands on the first one. A membership tied to one
 * branch stays exactly as it is.
 */
async function expandMemberships(ms: Membership[]): Promise<{ memberships: Membership[]; notice: string }> {
  const out: Membership[] = [];
  const withoutBranch: string[] = [];
  for (const m of ms) {
    if (m.branchId) {
      out.push(m);
      continue;
    }
    const r = await orgBranches(m.organizationId);
    const branches = r.ok ? r.data.branches.filter((b) => b.isActive) : [];
    if (!branches.length) {
      withoutBranch.push(m.organization.name);
      continue;
    }
    for (const b of branches) out.push({ ...m, branchId: b.id, branchName: b.name });
  }
  const notice = withoutBranch.length
    ? `${withoutBranch.join('، ')}: مفيش فرع مفعّل لسه. الخدمات والمواعيد بتتنشر على فرع، فاطلب من إدارة ميعاد تضيف فرع.`
    : '';
  return { memberships: out, notice };
}

export default function StaffScreen() {
  const [session, setSession] = useState<StaffSession | null>(null);
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState(false);
  const [account, setAccount] = useState(false);
  const [reports, setReports] = useState(false);
  const [payments, setPayments] = useState(false);
  const [tab, setTab] = useState<'' | 'phone' | 'schedule' | 'password'>('');
  /** The bell: its own screen, the badge number, and the booking an item asked for. */
  const [notifs, setNotifs] = useState(false);
  const [unread, setUnread] = useState(0);
  const [focus, setFocus] = useState<{ bookingId: string; organizationId: string; branchId: string | null } | null>(null);
  useEffect(() => {
    void (async () => {
      const s = await loadStaff();
      if (s) {
        setTokens({ access: s.token, refresh: s.refreshToken }, (t) => void saveStaff({ ...s, token: t.access, refreshToken: t.refresh }));
        // A session saved by an older build can still hold a clinic-wide membership; give it its branches now.
        if (s.memberships.some((m) => !m.branchId)) {
          const { memberships, notice } = await expandMemberships(s.memberships);
          const fixed = { ...s, memberships, notice: notice || s.notice };
          if (memberships.length) {
            await saveStaff(fixed);
            setSession(fixed);
            setReady(true);
            return;
          }
          await clearStaff();
          setSession(null);
          setReady(true);
          return;
        }
        void registerForPush();
      }
      setSession(s);
      setReady(true);
    })();
  }, []);
  /**
   * The badge: how many items this member has not read, across every clinic and branch they belong to (the app has no
   * clinic scope selector, so there is nothing to narrow it by). It asks every 30 seconds while the app is in the
   * foreground, and again the moment the app comes back, which is when a receptionist actually looks at the phone.
   */
  useEffect(() => {
    if (!session) return;
    let stopped = false;
    const tick = async () => {
      const r = await staffNotificationCount();
      if (!stopped && r.ok) setUnread(Number(r.data.unread ?? 0));
    };
    void tick();
    const timer = setInterval(() => void tick(), 30_000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void tick();
    });
    return () => {
      stopped = true;
      clearInterval(timer);
      sub.remove();
    };
  }, [session]);
  if (!ready) return <Loading text="جاري تجهيز حسابك..." />;
  if (!session) return <Login onDone={setSession} />;
  const expire = async () => {
    setTokens(null);
    await clearStaff();
    setSession(null);
  };
  const ownerOrg = session.memberships.find((x) => x.role === 'OWNER')?.organizationId;
  const first = session.memberships[0];
  const anyRole = (...roles: string[]) => session.memberships.some((x) => roles.includes(x.role));
  const canRun = anyRole('OWNER', 'MANAGER', 'RECEPTION');
  const canManageHours = anyRole('OWNER', 'MANAGER');
  const isDoctor = anyRole('DOCTOR');
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: 12, paddingBottom: 0 }}>
        <Bell count={unread} onPress={() => setNotifs((open) => !open)} />
        <Chip
          label="الحجوزات"
          active={!profile && !reports && !payments && !tab}
          onPress={() => {
            setTab('');
            setProfile(false);
            setAccount(false);
            setReports(false);
            setPayments(false);
          }}
        />
        <Chip
          label="التقارير"
          active={reports}
          onPress={() => {
            setTab('');
            setProfile(false);
            setAccount(false);
            setPayments(false);
            setReports(true);
          }}
        />
        {canRun && (
          <Chip
            label="حجز تليفون"
            active={tab === 'phone'}
            onPress={() => {
              setTab('phone');
              setProfile(false);
              setAccount(false);
              setReports(false);
              setPayments(false);
            }}
          />
        )}
        {canManageHours && (
          <Chip
            label="مواعيد العمل"
            active={tab === 'schedule'}
            onPress={() => {
              setTab('schedule');
              setProfile(false);
              setAccount(false);
              setReports(false);
              setPayments(false);
            }}
          />
        )}
        {ownerOrg && (
          <Chip
            label="الدفع"
            active={payments}
            onPress={() => {
              setTab('');
              setProfile(false);
              setAccount(false);
              setReports(false);
              setPayments(true);
            }}
          />
        )}
        {isDoctor && (
          <Chip
            label="صفحتي"
            active={profile}
            onPress={() => {
              setTab('');
              setReports(false);
              setPayments(false);
              setProfile(true);
            }}
          />
        )}
        <Chip
          label="كلمة المرور"
          active={tab === 'password'}
          onPress={() => {
            setTab('password');
            setProfile(false);
            setAccount(false);
            setReports(false);
            setPayments(false);
          }}
        />
        <Chip
          label="الحساب"
          active={account}
          onPress={() => {
            setTab('');
            setProfile(false);
            setReports(false);
            setPayments(false);
            setAccount(true);
          }}
        />
      </View>
      <View style={{ flex: 1 }}>
        {notifs ? (
          <NotificationsScreen
            onBack={() => setNotifs(false)}
            onUnread={setUnread}
            onOpen={(item) => {
              setNotifs(false);
              if (!item.bookingId) return;
              setFocus({ bookingId: item.bookingId, organizationId: item.organizationId, branchId: item.branchId });
              setTab('');
              setProfile(false);
              setAccount(false);
              setReports(false);
              setPayments(false);
            }}
          />
        ) : (
          <>
            {session.notice ? (
              <View style={{ paddingHorizontal: 12, paddingTop: 8 }}>
                <Notice text={session.notice} />
              </View>
            ) : null}
            {account ? (
              <AccountScreen
                name={session.name}
                onExpired={expire}
                onDeleted={async () => {
                  await clearStaff();
                  setTokens(null);
                  setSession(null);
                }}
              />
            ) : tab === 'password' ? (
              <ChangePassword onDone={expire} />
            ) : tab === 'phone' && first.branchId ? (
              <PhoneBooking organizationId={first.organizationId} branchId={first.branchId} />
            ) : tab === 'schedule' && first.branchId ? (
              <ScheduleEditor organizationId={first.organizationId} branchId={first.branchId} />
            ) : payments && ownerOrg ? (
              <OwnerPaymentsScreen organizationId={ownerOrg} onExpired={expire} />
            ) : reports ? (
              <ScrollView>
                <ReportsView
                  fetcher={staffReport}
                  base={`/bookings/organizations/${first.organizationId}/branches/${first.branchId}`}
                  onExpired={expire}
                />
              </ScrollView>
            ) : profile ? (
              <DoctorScreen onExpired={expire} />
            ) : (
              <Bookings
                session={session}
                focus={focus}
                onLogout={async () => {
                  await staffLogout(session.refreshToken);
                  setTokens(null);
                  await clearStaff();
                  setSession(null);
                }}
                onExpired={expire}
              />
            )}
          </>
        )}
      </View>
    </View>
  );
}

function Login({ onDone }: { onDone: (s: StaffSession) => void }) {
  const [id, setId] = useState('');
  const [pw, setPw] = useState('');
  // A refusal belongs under the password it is about; anything else the door has to say stays in the notice below.
  const [pwError, setPwError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  async function go() {
    setBusy(true);
    setMsg('');
    setPwError('');
    const clean = id.trim().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
    const r = await staffLogin(clean.includes('@') ? clean : clean.replace(/\s/g, ''), pw);
    setBusy(false);
    if (!r.ok) {
      setPwError(
        r.status === 429
          ? 'محاولات كتير. استنى 15 دقيقة وحاول تاني.'
          : r.status === 0
            ? 'مفيش اتصال بالإنترنت، أو الموقع لسه بيصحى. جرّب تاني بعد دقيقة.'
            : r.status >= 500
              ? 'في مشكلة عندنا. جرّب تاني بعد شوية.'
              : 'البريد/الموبايل أو كلمة المرور غلط. لو نسيتها كلم المدير.',
      );
      return;
    }
    const ms = r.data.user.memberships;
    // The branch read needs the token, so the session starts before the memberships are expanded.
    setTokens({ access: r.data.accessToken, refresh: r.data.refreshToken });
    // A clinic-wide member (the owner created with the clinic, or a receptionist or doctor added for all branches)
    // lands on the clinic's first branch, which is where services, hours and phone booking live.
    const { memberships, notice } = await expandMemberships(ms);
    if (!memberships.length) {
      setMsg(notice || 'الحساب مش مربوط بفرع. اطلب من المدير يضيفك على فرع.');
      setTokens({ access: r.data.accessToken });
      await staffLogout(r.data.refreshToken);
      setTokens(null);
      return;
    }
    const s = { token: r.data.accessToken, refreshToken: r.data.refreshToken, name: r.data.user.displayName, memberships, notice };
    await saveStaff(s);
    setTokens({ access: s.token, refresh: s.refreshToken }, (t) => void saveStaff({ ...s, token: t.access, refreshToken: t.refresh }));
    void registerForPush();
    onDone(s);
  }
  return (
    <LoginScaffold
      title="دخول الموظفين"
      intro="للعيادات والمعامل والصيدليات: ادخل بالحساب اللي المدير عملهولك."
      recovery={STAFF_RECOVERY}
    >
      <LoginField
        label="البريد أو الموبايل"
        kind="person"
        value={id}
        onChangeText={setId}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
      />
      <LoginField
        label="كلمة المرور"
        kind="lock"
        value={pw}
        onChangeText={setPw}
        secureTextEntry={!show}
        autoCapitalize="none"
        autoCorrect={false}
        textContentType="password"
        returnKeyType="go"
        error={pwError || undefined}
        onSubmitEditing={() => {
          if (id && pw && !busy) void go();
        }}
      />
      <RevealToggle show={show} onPress={() => setShow(!show)} />
      <Notice text={msg} />
      <LoginSubmit label="دخول" busy={busy} disabled={!id || !pw} onPress={() => void go()} />
    </LoginScaffold>
  );
}

function ChangePassword({ onDone }: { onDone: () => void }) {
  const [cur, setCur] = useState('');
  const [nw, setNw] = useState('');
  const [cf, setCf] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  async function go() {
    setMsg('');
    if (nw.length < 12) {
      setMsg('كلمة المرور الجديدة لازم تكون 12 حرف على الأقل.');
      return;
    }
    if (nw !== cf) {
      setMsg('تأكيد كلمة المرور مش مطابق.');
      return;
    }
    setBusy(true);
    const r = await staffChangePassword(cur, nw);
    setBusy(false);
    if (r.ok) {
      setMsg('اتغيرت كلمة المرور. سجل دخول تاني بالجديدة.');
      setTimeout(onDone, 1500);
    } else setMsg('كلمة المرور الحالية غلط أو حصلت مشكلة. جرّب تاني.');
  }
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
      <T bold size={type.h2}>
        تغيير كلمة المرور
      </T>
      <Field label="كلمة المرور الحالية" value={cur} onChangeText={setCur} secureTextEntry autoCapitalize="none" autoCorrect={false} />
      <Field
        label="كلمة المرور الجديدة (12 حرف على الأقل)"
        value={nw}
        onChangeText={setNw}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Field label="تأكيد كلمة المرور الجديدة" value={cf} onChangeText={setCf} secureTextEntry autoCapitalize="none" autoCorrect={false} />
      <Notice text={msg} />
      <Btn label="حفظ" onPress={() => void go()} busy={busy} disabled={!cur || !nw || !cf} />
    </ScrollView>
  );
}

type FocusBooking = { bookingId: string; organizationId: string; branchId: string | null };

function Bookings({
  session,
  focus,
  onLogout,
  onExpired,
}: {
  session: StaffSession;
  focus?: FocusBooking | null;
  onLogout: () => void;
  onExpired: () => void;
}) {
  /** The membership the item opened from the bell points at, when it is one this person belongs to. */
  const target = focus
    ? (session.memberships.find((x) => x.organizationId === focus.organizationId && (!focus.branchId || x.branchId === focus.branchId)) ??
      session.memberships.find((x) => x.organizationId === focus.organizationId))
    : undefined;
  const [m, setM] = useState<Membership>(target ?? session.memberships[0]);
  const isDoc = session.memberships[0]?.role === 'DOCTOR';
  // Reception opens on what needs action (pending requests); doctors open on today's confirmed visits. An item opened
  // from the bell shows every status instead, so the booking it names is there whatever happened to it since.
  const [status, setStatus] = useState(focus ? '' : isDoc ? 'CONFIRMED' : 'PENDING');
  const [today, setToday] = useState(focus ? false : isDoc);
  const [focused, setFocused] = useState<FocusBooking | null>(focus ?? null);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const listRef = useRef<FlatList<StaffBooking>>(null);
  const [rows, setRows] = useState<StaffBooking[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [picker, setPicker] = useState<{ b: StaffBooking; date: string; slots: StaffSlot[] } | null>(null);
  const canManage = ['OWNER', 'MANAGER', 'RECEPTION'].includes(m.role);
  const org = m.organizationId;
  const branch = m.branchId as string;

  const [newCount, setNewCount] = useState(0);
  const knownPending = useState(() => new Set<string>())[0];
  const load = useCallback(async () => {
    setBusy(true);
    const r = await staffList(session.token, org, branch, status || undefined);
    setBusy(false);
    if (r.ok) setRows(r.data.bookings);
    else if (r.status === 401) onExpired();
    else setMsg('مقدرناش نحمّل الحجوزات.');
    if (r.ok) setLoadedOnce(true);
  }, [session.token, org, branch, status, onExpired]);
  useEffect(() => {
    void load();
  }, [load]);
  /** An item from the bell: land on its clinic and branch, show every status, and remember what to highlight. */
  useEffect(() => {
    if (!focus) return;
    const t =
      session.memberships.find((x) => x.organizationId === focus.organizationId && (!focus.branchId || x.branchId === focus.branchId)) ??
      session.memberships.find((x) => x.organizationId === focus.organizationId);
    if (t) setM(t);
    setToday(false);
    setStatus('');
    setFocused(focus);
  }, [focus, session.memberships]);
  // New-booking alert: check the pending queue every 45 seconds and flag arrivals.
  useEffect(() => {
    const tick = async () => {
      const r = await staffList(session.token, org, branch, 'PENDING');
      if (!r.ok) return;
      if (!knownPending.size) {
        r.data.bookings.forEach((b) => knownPending.add(b.id));
        return;
      }
      const fresh = r.data.bookings.filter((b) => !knownPending.has(b.id));
      if (fresh.length) {
        fresh.forEach((b) => knownPending.add(b.id));
        setNewCount((n) => n + fresh.length);
      }
    };
    void tick();
    const t = setInterval(() => void tick(), 45000);
    return () => clearInterval(t);
  }, [session.token, org, branch, knownPending]);

  async function act(b: StaffBooking, action: 'cancel' | 'reissue-token' | 'complete' | 'no-show') {
    const run = async () => {
      const r = await staffAction(session.token, org, branch, b.id, action);
      if (!r.ok) {
        setMsg(
          action === 'complete' || action === 'no-show'
            ? 'مينفعش تقفل الزيارة قبل ميعادها بأكتر من ساعة.'
            : r.status === 403
              ? 'دورك مش بيسمح بالعملية دي.'
              : 'مقدرناش نعملها.',
        );
        return;
      }
      setMsg(
        action === 'complete'
          ? 'اتسجلت: تمت الزيارة.'
          : action === 'no-show'
            ? 'اتسجل: لم يحضر.'
            : action === 'reissue-token'
              ? `رمز جديد للحجز ${b.publicReference}: ${r.data.manageToken} (يظهر مرة واحدة، ابعته للمريض)`
              : 'تم الإلغاء.',
      );
      void load();
    };
    if (action === 'no-show')
      Alert.alert('لم يحضر', `تسجيل إن ${b.patientNameSnapshot} ماحضرش؟`, [{ text: 'لا' }, { text: 'نعم', onPress: () => void run() }]);
    else if (action === 'cancel')
      Alert.alert('إلغاء', `إلغاء ${b.publicReference}؟`, [
        { text: 'لا' },
        { text: 'نعم', style: 'destructive', onPress: () => void run() },
      ]);
    else await run();
  }
  async function openPicker(b: StaffBooking, date: string) {
    setPicker({ b, date, slots: [] });
    const r = await staffSlots(session.token, org, branch, b.branchServiceId, date);
    // A time kept for the person at the front of that day's waiting list is free only for the booking it is kept for.
    if (r.ok)
      setPicker({
        b,
        date,
        slots: r.data.filter(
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
    const action = picker.b.status === 'PENDING' ? 'confirm' : 'reschedule';
    const r = await staffAction(session.token, org, branch, picker.b.id, action, { slotId });
    if (!r.ok) {
      setMsg(r.status === 409 ? 'الميعاد مبقاش متاح أو الحجز اتغير. اختار تاني.' : 'مقدرناش نعملها.');
      return;
    }
    setMsg(action === 'confirm' ? 'اتأكد الحجز.' : 'اتغيّر الميعاد.');
    setPicker(null);
    void load();
  }

  // Scroll the booking an item opened to, once the list that contains it has rendered.
  useEffect(() => {
    if (!focused) return;
    const data = today
      ? rows.filter((r) => r.confirmedStartAt && cairoDay(r.confirmedStartAt) === cairoDay(new Date().toISOString()))
      : rows;
    const i = data.findIndex((r) => r.id === focused.bookingId);
    if (i >= 0) listRef.current?.scrollToIndex({ index: i, viewPosition: 0.2, animated: false });
  }, [rows, focused, today]);

  const shown = today
    ? rows.filter((r) => r.confirmedStartAt && cairoDay(r.confirmedStartAt) === cairoDay(new Date().toISOString()))
    : rows;
  /** The item opened a booking this member cannot see here: say so instead of looking like nothing happened. */
  const focusMissing = !!focused && loadedOnce && !busy && !shown.some((r) => r.id === focused.bookingId);

  return (
    <FlatList
      ref={listRef}
      data={shown}
      keyExtractor={(r) => r.id}
      refreshing={busy}
      onRefresh={() => void load()}
      contentContainerStyle={{ padding: 16, gap: 12 }}
      onScrollToIndexFailed={({ index, averageItemLength }) =>
        listRef.current?.scrollToOffset({ offset: Math.max(0, index * averageItemLength - 60), animated: false })
      }
      ListHeaderComponent={
        <View style={{ gap: space.md }}>
          <T bold size={type.display}>
            الحجوزات
          </T>
          {session.memberships.length > 1 && (
            <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
              {session.memberships.map((x) => (
                <Chip
                  key={`${x.organizationId}${x.branchId}${x.role}`}
                  label={`${x.organization.name} (${x.role})`}
                  active={x === m}
                  onPress={() => {
                    setM(x);
                    setFocused(null);
                  }}
                />
              ))}
            </View>
          )}
          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
            {[
              ['PENDING', 'محتاج رد'],
              ['CONFIRMED', 'مؤكد'],
              ['', 'الكل'],
            ].map(([v, l]) => (
              <Chip
                key={v}
                label={l}
                active={!today && status === v}
                onPress={() => {
                  setToday(false);
                  setStatus(v);
                  setFocused(null);
                }}
              />
            ))}
            <Chip
              label="النهارده"
              active={today}
              onPress={() => {
                setStatus('CONFIRMED');
                setToday(true);
                setFocused(null);
              }}
            />
          </View>
          {newCount > 0 ? (
            <Card>
              <T bold>في {newCount} حجز جديد وصل.</T>
              <Btn
                label="عرض الطلبات الجديدة"
                onPress={() => {
                  setNewCount(0);
                  setToday(false);
                  setStatus('PENDING');
                  void load();
                }}
              />
            </Card>
          ) : null}
          <Notice text={msg} />
          {focusMissing ? <Notice text="الحجز اللي في الإشعار مش ظاهر في قائمتك. يمكن يكون في فرع تاني أو الحساب مش شايفه." /> : null}
          {picker && (
            <Card>
              <T bold>اختار ميعاد لـ {picker.b.patientNameSnapshot}</T>
              <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
                {nextDays(7).map((d) => (
                  <Chip key={d} label={d.slice(5)} active={d === picker.date} onPress={() => void openPicker(picker.b, d)} />
                ))}
              </View>
              {picker.slots.length
                ? (() => {
                    const pref = picker.b.preferredStartAt ? new Date(picker.b.preferredStartAt).getTime() : Date.now();
                    const best = [...picker.slots].sort(
                      (a, b) => Math.abs(new Date(a.startsAt).getTime() - pref) - Math.abs(new Date(b.startsAt).getTime() - pref),
                    )[0];
                    return (
                      <Btn
                        label={`${picker.b.status === 'PENDING' ? 'تأكيد' : 'نقل'} على ${fmtTime(best.startsAt)} (أقرب ميعاد)`}
                        onPress={() => void assign(best.id)}
                      />
                    );
                  })()
                : null}
              {picker.date ? (
                picker.slots.length ? (
                  <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
                    {picker.slots.map((sl) => (
                      <Chip key={sl.id} label={fmtTime(sl.startsAt)} onPress={() => void assign(sl.id)} />
                    ))}
                  </View>
                ) : (
                  <T muted>مفيش مواعيد فاضية.</T>
                )
              ) : null}
              <Btn label="إغلاق" kind="ghost" onPress={() => setPicker(null)} />
            </Card>
          )}
        </View>
      }
      ListEmptyComponent={
        busy ? undefined : (
          <EmptyState
            title={today ? 'مفيش مواعيد مؤكدة النهارده.' : status === 'PENDING' ? 'مفيش طلبات محتاجة رد. تمام!' : 'مفيش حجوزات.'}
            body={
              today
                ? 'المواعيد المؤكدة للنهارده هتظهر هنا أول ما تيجي.'
                : status === 'PENDING'
                  ? 'أي طلب جديد من المرضى هيظهر هنا، ومحتاج رد من الاستقبال.'
                  : 'الحجوزات اللي بتوصل للعيادة هتظهر هنا.'
            }
          />
        )
      }
      ListFooterComponent={
        <View style={{ marginTop: 8 }}>
          <Btn label={`خروج (${session.name})`} kind="ghost" onPress={onLogout} />
        </View>
      }
      renderItem={({ item: b }) => (
        <Card highlight={focused?.bookingId === b.id}>
          <T bold>
            {b.patientNameSnapshot} · {statusAr[b.status] ?? b.status}
          </T>
          <T muted>
            {b.paymentMethod === 'ONLINE'
              ? b.payment?.status === 'PAID'
                ? 'مدفوع أونلاين'
                : b.payment?.status === 'REFUND_DUE'
                  ? 'مستحق رد المبلغ'
                  : 'أونلاين: لسه ما اتدفعش'
              : 'كاش في العيادة'}
          </T>
          <T muted>
            {b.patientPhoneSnapshot} · {b.publicReference}
          </T>
          <T muted>
            {b.confirmedStartAt
              ? `الميعاد: ${fmtDateTime(b.confirmedStartAt)}`
              : b.preferredStartAt
                ? `الوقت المفضل: ${fmtDateTime(b.preferredStartAt)}`
                : ''}
          </T>
          <Btn
            label={`اتصال بالمريض ${b.patientPhoneSnapshot}`}
            kind="ghost"
            onPress={() => void Linking.openURL(`tel:${b.patientPhoneSnapshot}`)}
          />
          {['PENDING', 'CONFIRMED'].includes(b.status) && (
            <View style={{ gap: 8 }}>
              {(b.status === 'CONFIRMED' || b.mode === 'REQUEST') && (
                <Btn
                  label={b.status === 'PENDING' ? 'تأكيد' : 'تغيير الميعاد'}
                  onPress={() =>
                    void openPicker(
                      b,
                      b.preferredStartAt && cairoDay(b.preferredStartAt) >= nextDays(1)[0] ? cairoDay(b.preferredStartAt) : nextDays(2)[1],
                    )
                  }
                />
              )}
              {b.status === 'CONFIRMED' && (
                <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
                  <Btn label="تمت الزيارة" onPress={() => void act(b, 'complete')} />
                  <Btn label="لم يحضر" kind="ghost" onPress={() => void act(b, 'no-show')} />
                </View>
              )}
              {canManage && <Btn label="رمز إدارة جديد" kind="ghost" onPress={() => void act(b, 'reissue-token')} />}
              <Btn label="إلغاء" kind="danger" onPress={() => void act(b, 'cancel')} />
            </View>
          )}
        </Card>
      )}
    />
  );
}

/**
 * The bell in the staff header: how much the clinic has not read, and one tap to the list. It is drawn here rather
 * than pulled from an icon package, because the app ships no icon library and one glyph is not worth adding one.
 */
function Bell({ count, onPress }: { count: number; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count > 0 ? `الإشعارات، ${count} غير مقروء` : 'الإشعارات'}
      onPress={onPress}
      style={({ pressed }) => [bell.wrap, pressed && { opacity: 0.7 }]}
    >
      <View style={bell.dome} />
      <View style={bell.brim} />
      {count > 0 ? (
        <View style={bell.badge}>
          <Text style={bell.badgeText}>{count > 99 ? `${arNum(99)}+` : arNum(count)}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const bell = StyleSheet.create({
  wrap: {
    width: 48,
    height: 48,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dome: {
    width: 16,
    height: 15,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    borderWidth: 2,
    borderBottomWidth: 0,
    borderColor: colors.ink,
  },
  brim: { width: 22, height: 2, borderRadius: shape.rPill, backgroundColor: colors.ink, marginTop: space.xs },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 20,
    height: 20,
    borderRadius: 999,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  // A weight is a family name here: fontWeight alone would leave this count in the system font.
  badgeText: { color: colors.white, fontSize: type.micro, fontFamily: font.bold },
});
