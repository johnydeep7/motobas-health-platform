import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Linking, ScrollView, View } from 'react-native';
import { Membership, orgBranches, setTokens, staffAction, staffChangePassword, staffList, staffLogin, staffReport, staffLogout, staffSlots, StaffBooking, StaffSlot } from '../api';
import { clearStaff, loadStaff, saveStaff, StaffSession } from '../storage';
import { registerForPush } from '../push';
import DoctorScreen from './DoctorScreen';
import ReportsView from './ReportsView';
import { PhoneBooking, ScheduleEditor } from './ManageScreen';
import OwnerPaymentsScreen from './OwnerPaymentsScreen';
import { Btn, Card, Chip, Field, fmtDateTime, fmtTime, Loading, nextDays, Notice, statusAr, T } from '../ui';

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
    if (m.branchId) { out.push(m); continue; }
    const r = await orgBranches(m.organizationId);
    const branches = r.ok ? r.data.branches.filter((b) => b.isActive) : [];
    if (!branches.length) { withoutBranch.push(m.organization.name); continue; }
    for (const b of branches) out.push({ ...m, branchId: b.id, branchName: b.name });
  }
  const notice = withoutBranch.length
    ? `${withoutBranch.join('، ')}: مفيش فرع مفعّل لسه. الخدمات والمواعيد بتتنشر على فرع، فاطلب من إدارة المنصة تضيف فرع.`
    : '';
  return { memberships: out, notice };
}

export default function StaffScreen() {
  const [session, setSession] = useState<StaffSession | null>(null);
  const [ready, setReady] = useState(false);
  const [profile, setProfile] = useState(false);
  const [reports, setReports] = useState(false);
  const [payments, setPayments] = useState(false);
  const [tab, setTab] = useState<'' | 'phone' | 'schedule' | 'password'>('');
  useEffect(() => { void (async () => {
    const s = await loadStaff();
    if (s) {
      setTokens({ access: s.token, refresh: s.refreshToken }, (t) => void saveStaff({ ...s, token: t.access, refreshToken: t.refresh }));
      // A session saved by an older build can still hold a clinic-wide membership; give it its branches now.
      if (s.memberships.some((m) => !m.branchId)) {
        const { memberships, notice } = await expandMemberships(s.memberships);
        const fixed = { ...s, memberships, notice: notice || s.notice };
        if (memberships.length) { await saveStaff(fixed); setSession(fixed); setReady(true); return; }
        await clearStaff(); setSession(null); setReady(true); return;
      }
      void registerForPush();
    }
    setSession(s); setReady(true);
  })(); }, []);
  if (!ready) return <Loading text="جاري تجهيز حسابك..." />;
  if (!session) return <Login onDone={setSession} />;
  const expire = async () => { setTokens(null); await clearStaff(); setSession(null); };
  const ownerOrg = session.memberships.find((x) => x.role === 'OWNER')?.organizationId;
  const first = session.memberships[0];
  const anyRole = (...roles: string[]) => session.memberships.some((x) => roles.includes(x.role));
  const canRun = anyRole('OWNER', 'MANAGER', 'RECEPTION'); const canManageHours = anyRole('OWNER', 'MANAGER');
  const isDoctor = anyRole('DOCTOR');
  return <View style={{ flex: 1 }}>
    <View style={{ flexDirection: 'row-reverse', gap: 8, padding: 12, paddingBottom: 0 }}><Chip label="الحجوزات" active={!profile && !reports && !payments && !tab} onPress={() => { setTab(''); setProfile(false); setReports(false); setPayments(false); }} /><Chip label="التقارير" active={reports} onPress={() => { setTab(''); setProfile(false); setPayments(false); setReports(true); }} />{canRun && <Chip label="حجز تليفون" active={tab === 'phone'} onPress={() => { setTab('phone'); setProfile(false); setReports(false); setPayments(false); }} />}{canManageHours && <Chip label="مواعيد العمل" active={tab === 'schedule'} onPress={() => { setTab('schedule'); setProfile(false); setReports(false); setPayments(false); }} />}{ownerOrg && <Chip label="الدفع" active={payments} onPress={() => { setTab(''); setProfile(false); setReports(false); setPayments(true); }} />}{isDoctor && <Chip label="ملفي وجدولي" active={profile} onPress={() => { setTab(''); setReports(false); setPayments(false); setProfile(true); }} />}<Chip label="كلمة المرور" active={tab === 'password'} onPress={() => { setTab('password'); setProfile(false); setReports(false); setPayments(false); }} /></View>
    <View style={{ flex: 1 }}>{session.notice ? <View style={{ paddingHorizontal: 12, paddingTop: 8 }}><Notice text={session.notice} /></View> : null}{tab === 'password' ? <ChangePassword onDone={expire} /> : tab === 'phone' && first.branchId ? <PhoneBooking organizationId={first.organizationId} branchId={first.branchId} /> : tab === 'schedule' && first.branchId ? <ScheduleEditor organizationId={first.organizationId} branchId={first.branchId} /> : payments && ownerOrg ? <OwnerPaymentsScreen organizationId={ownerOrg} onExpired={expire} /> : reports ? <ScrollView><ReportsView fetcher={staffReport} base={`/bookings/organizations/${first.organizationId}/branches/${first.branchId}`} onExpired={expire} /></ScrollView> : profile ? <DoctorScreen onExpired={expire} /> : <Bookings session={session} onLogout={async () => { await staffLogout(session.refreshToken); setTokens(null); await clearStaff(); setSession(null); }} onExpired={expire} />}</View>
  </View>;
}

function Login({ onDone }: { onDone: (s: StaffSession) => void }) {
  const [id, setId] = useState(''); const [pw, setPw] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false); const [show, setShow] = useState(false);
  async function go() {
    setBusy(true); setMsg('');
    const clean = id.trim().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
    const r = await staffLogin(clean.includes('@') ? clean : clean.replace(/\s/g, ''), pw);
    setBusy(false);
    if (!r.ok) { setMsg(r.status === 429 ? 'محاولات كتير. استنى 15 دقيقة وحاول تاني.' : r.status === 0 ? 'مفيش اتصال بالإنترنت أو السيرفر لسه بيصحى. جرب تاني بعد دقيقة.' : r.status >= 500 ? 'في مشكلة عندنا. جرب تاني بعد شوية.' : 'البريد/الموبايل أو كلمة المرور غلط. لو نسيتها كلم المدير.'); return; }
    const ms = r.data.user.memberships;
    // The branch read needs the token, so the session starts before the memberships are expanded.
    setTokens({ access: r.data.accessToken, refresh: r.data.refreshToken });
    // A clinic-wide member (the owner created with the clinic, or a receptionist or doctor added for all branches)
    // lands on the clinic's first branch, which is where services, hours and phone booking live.
    const { memberships, notice } = await expandMemberships(ms);
    if (!memberships.length) {
      setMsg(notice || 'الحساب مش مربوط بفرع. اطلب من المدير يضيفك على فرع.');
      setTokens({ access: r.data.accessToken }); await staffLogout(r.data.refreshToken); setTokens(null); return;
    }
    const s = { token: r.data.accessToken, refreshToken: r.data.refreshToken, name: r.data.user.displayName, memberships, notice };
    await saveStaff(s); setTokens({ access: s.token, refresh: s.refreshToken }, (t) => void saveStaff({ ...s, token: t.access, refreshToken: t.refresh })); void registerForPush(); onDone(s);
  }
  return <View style={{ padding: 16, gap: 12 }}>
    <T bold size={20}>دخول الموظفين</T>
    <Field label="البريد أو الموبايل" value={id} onChangeText={setId} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" />
    <Field label="كلمة المرور" value={pw} onChangeText={setPw} secureTextEntry={!show} autoCapitalize="none" autoCorrect={false} textContentType="password" returnKeyType="go" onSubmitEditing={() => { if (id && pw && !busy) void go(); }} />
    <Chip label={show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'} active={show} onPress={() => setShow(!show)} />
    <Notice text={msg} /><Btn label="دخول" onPress={() => void go()} busy={busy} disabled={!id || !pw} />
  </View>;
}

function ChangePassword({ onDone }: { onDone: () => void }) {
  const [cur, setCur] = useState(''); const [nw, setNw] = useState(''); const [cf, setCf] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  async function go() {
    setMsg('');
    if (nw.length < 12) { setMsg('كلمة المرور الجديدة لازم تكون 12 حرف على الأقل.'); return; }
    if (nw !== cf) { setMsg('تأكيد كلمة المرور مش مطابق.'); return; }
    setBusy(true);
    const r = await staffChangePassword(cur, nw);
    setBusy(false);
    if (r.ok) { setMsg('اتغيرت كلمة المرور. سجل دخول تاني بالجديدة.'); setTimeout(onDone, 1500); }
    else setMsg('كلمة المرور الحالية غلط أو حصلت مشكلة. جرب تاني.');
  }
  return <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
    <T bold size={20}>تغيير كلمة المرور</T>
    <Field label="كلمة المرور الحالية" value={cur} onChangeText={setCur} secureTextEntry autoCapitalize="none" autoCorrect={false} />
    <Field label="كلمة المرور الجديدة (12 حرف على الأقل)" value={nw} onChangeText={setNw} secureTextEntry autoCapitalize="none" autoCorrect={false} />
    <Field label="تأكيد كلمة المرور الجديدة" value={cf} onChangeText={setCf} secureTextEntry autoCapitalize="none" autoCorrect={false} />
    <Notice text={msg} /><Btn label="حفظ" onPress={() => void go()} busy={busy} disabled={!cur || !nw || !cf} />
  </ScrollView>;
}

function Bookings({ session, onLogout, onExpired }: { session: StaffSession; onLogout: () => void; onExpired: () => void }) {
  const [m, setM] = useState<Membership>(session.memberships[0]);
  const isDoc = session.memberships[0]?.role === 'DOCTOR';
  // Reception opens on what needs action (pending requests); doctors open on today's confirmed visits.
  const [status, setStatus] = useState(isDoc ? 'CONFIRMED' : 'PENDING');
  const [today, setToday] = useState(isDoc);
  const [rows, setRows] = useState<StaffBooking[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [picker, setPicker] = useState<{ b: StaffBooking; date: string; slots: StaffSlot[] } | null>(null);
  const canManage = ['OWNER', 'MANAGER', 'RECEPTION'].includes(m.role);
  const org = m.organizationId; const branch = m.branchId as string;

  const [newCount, setNewCount] = useState(0);
  const knownPending = useState(() => new Set<string>())[0];
  const load = useCallback(async () => {
    setBusy(true);
    const r = await staffList(session.token, org, branch, status || undefined);
    setBusy(false);
    if (r.ok) setRows(r.data.bookings); else if (r.status === 401) onExpired(); else setMsg('تعذر تحميل الحجوزات.');
  }, [session.token, org, branch, status, onExpired]);
  useEffect(() => { void load(); }, [load]);
  // New-booking alert: check the pending queue every 45 seconds and flag arrivals.
  useEffect(() => {
    const tick = async () => {
      const r = await staffList(session.token, org, branch, 'PENDING');
      if (!r.ok) return;
      if (!knownPending.size) { r.data.bookings.forEach((b) => knownPending.add(b.id)); return; }
      const fresh = r.data.bookings.filter((b) => !knownPending.has(b.id));
      if (fresh.length) { fresh.forEach((b) => knownPending.add(b.id)); setNewCount((n) => n + fresh.length); }
    };
    void tick();
    const t = setInterval(() => void tick(), 45000);
    return () => clearInterval(t);
  }, [session.token, org, branch, knownPending]);

  async function act(b: StaffBooking, action: 'cancel' | 'reissue-token' | 'complete' | 'no-show') {
    const run = async () => {
      const r = await staffAction(session.token, org, branch, b.id, action);
      if (!r.ok) { setMsg(action === 'complete' || action === 'no-show' ? 'مينفعش تقفل الزيارة قبل ميعادها بأكتر من ساعة.' : r.status === 403 ? 'دورك مش بيسمح بالعملية دي.' : 'العملية فشلت.'); return; }
      setMsg(action === 'complete' ? 'اتسجلت: تمت الزيارة.' : action === 'no-show' ? 'اتسجل: لم يحضر.' : action === 'reissue-token' ? `رمز جديد للحجز ${b.publicReference}: ${r.data.manageToken} (يظهر مرة واحدة، ابعته للمريض)` : 'تم الإلغاء.');
      void load();
    };
    if (action === 'no-show') Alert.alert('لم يحضر', `تسجيل إن ${b.patientNameSnapshot} ماحضرش؟`, [{ text: 'لا' }, { text: 'نعم', onPress: () => void run() }]); else if (action === 'cancel') Alert.alert('إلغاء', `إلغاء ${b.publicReference}؟`, [{ text: 'لا' }, { text: 'نعم', style: 'destructive', onPress: () => void run() }]); else await run();
  }
  async function openPicker(b: StaffBooking, date: string) {
    setPicker({ b, date, slots: [] });
    const r = await staffSlots(session.token, org, branch, b.branchServiceId, date);
    if (r.ok) setPicker({ b, date, slots: r.data.filter((x) => x.status === 'OPEN' && x.bookedCount < x.capacity && new Date(x.startsAt) > new Date()) });
    else setMsg('تعذر تحميل المواعيد.');
  }
  async function assign(slotId: string) {
    if (!picker) return;
    const action = picker.b.status === 'PENDING' ? 'confirm' : 'reschedule';
    const r = await staffAction(session.token, org, branch, picker.b.id, action, { slotId });
    if (!r.ok) { setMsg(r.status === 409 ? 'الموعد مبقاش متاح أو الحجز اتغير. اختار تاني.' : 'العملية فشلت.'); return; }
    setMsg(action === 'confirm' ? 'تم تأكيد الحجز.' : 'تم تغيير الموعد.'); setPicker(null); void load();
  }

  return <FlatList data={today ? rows.filter((r) => r.confirmedStartAt && cairoDay(r.confirmedStartAt) === cairoDay(new Date().toISOString())) : rows} keyExtractor={(r) => r.id} refreshing={busy} onRefresh={() => void load()} contentContainerStyle={{ padding: 16, gap: 12 }}
    ListHeaderComponent={<View style={{ gap: 10 }}>
      <T bold size={20}>الحجوزات</T>
      {session.memberships.length > 1 && <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>{session.memberships.map((x) => <Chip key={`${x.organizationId}${x.branchId}${x.role}`} label={`${x.organization.name} (${x.role})`} active={x === m} onPress={() => setM(x)} />)}</View>}
      <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>{[['PENDING', 'محتاج رد'], ['CONFIRMED', 'مؤكد'], ['', 'الكل']].map(([v, l]) => <Chip key={v} label={l} active={!today && status === v} onPress={() => { setToday(false); setStatus(v); }} />)}<Chip label="النهارده" active={today} onPress={() => { setStatus('CONFIRMED'); setToday(true); }} /></View>
      {newCount > 0 ? <Card><T bold>في {newCount} حجز جديد وصل.</T><Btn label="عرض الطلبات الجديدة" onPress={() => { setNewCount(0); setToday(false); setStatus('PENDING'); void load(); }} /></Card> : null}
      <Notice text={msg} />
      {picker && <Card>
        <T bold>اختار موعد لـ {picker.b.patientNameSnapshot}</T>
        <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>{nextDays(7).map((d) => <Chip key={d} label={d.slice(5)} active={d === picker.date} onPress={() => void openPicker(picker.b, d)} />)}</View>
        {picker.slots.length ? (() => { const pref = picker.b.preferredStartAt ? new Date(picker.b.preferredStartAt).getTime() : Date.now(); const best = [...picker.slots].sort((a, b) => Math.abs(new Date(a.startsAt).getTime() - pref) - Math.abs(new Date(b.startsAt).getTime() - pref))[0]; return <Btn label={`${picker.b.status === 'PENDING' ? 'تأكيد' : 'نقل'} على ${fmtTime(best.startsAt)} (أقرب ميعاد)`} onPress={() => void assign(best.id)} />; })() : null}
        {picker.date ? (picker.slots.length ? <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>{picker.slots.map((sl) => <Chip key={sl.id} label={fmtTime(sl.startsAt)} onPress={() => void assign(sl.id)} />)}</View> : <T muted>مفيش مواعيد فاضية.</T>) : null}
        <Btn label="إغلاق" kind="ghost" onPress={() => setPicker(null)} />
      </Card>}
    </View>}
    ListEmptyComponent={busy ? undefined : <Notice text={today ? 'مفيش مواعيد مؤكدة النهارده.' : status === 'PENDING' ? 'مفيش طلبات محتاجة رد. تمام!' : 'مفيش حجوزات.'} />}
    ListFooterComponent={<View style={{ marginTop: 8 }}><Btn label={`خروج (${session.name})`} kind="ghost" onPress={onLogout} /></View>}
    renderItem={({ item: b }) => <Card>
      <T bold>{b.patientNameSnapshot} · {statusAr[b.status] ?? b.status}</T>
      <T muted>{b.paymentMethod === 'ONLINE' ? (b.payment?.status === 'PAID' ? 'مدفوع أونلاين' : b.payment?.status === 'REFUND_DUE' ? 'مستحق رد المبلغ' : 'أونلاين: لسه ما اتدفعش') : 'كاش في العيادة'}</T>
      <T muted>{b.patientPhoneSnapshot} · {b.publicReference}</T>
      <T muted>{b.confirmedStartAt ? `الموعد: ${fmtDateTime(b.confirmedStartAt)}` : b.preferredStartAt ? `الوقت المفضل: ${fmtDateTime(b.preferredStartAt)}` : ''}</T>
      <Btn label={`اتصال بالمريض ${b.patientPhoneSnapshot}`} kind="ghost" onPress={() => void Linking.openURL(`tel:${b.patientPhoneSnapshot}`)} />
      {['PENDING', 'CONFIRMED'].includes(b.status) && <View style={{ gap: 8 }}>
        {(b.status === 'CONFIRMED' || b.mode === 'REQUEST') && <Btn label={b.status === 'PENDING' ? 'تأكيد' : 'تغيير الموعد'} onPress={() => void openPicker(b, b.preferredStartAt && cairoDay(b.preferredStartAt) >= nextDays(1)[0] ? cairoDay(b.preferredStartAt) : nextDays(2)[1])} />}
        {b.status === 'CONFIRMED' && <View style={{ flexDirection: 'row-reverse', gap: 8 }}><Btn label="تمت الزيارة" onPress={() => void act(b, 'complete')} /><Btn label="لم يحضر" kind="ghost" onPress={() => void act(b, 'no-show')} /></View>}
        {canManage && <Btn label="رمز إدارة جديد" kind="ghost" onPress={() => void act(b, 'reissue-token')} />}
        <Btn label="إلغاء" kind="danger" onPress={() => void act(b, 'cancel')} />
      </View>}
    </Card>} />;
}
