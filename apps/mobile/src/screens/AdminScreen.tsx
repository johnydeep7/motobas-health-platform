import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Platform, ScrollView, View } from 'react-native';
import { adminActivation, adminBranches, AdminBranch, adminDashboard, adminLogin, adminLogout, adminQueues, adminReport, adminReview, AdminDashboard, AdminDoctor, AdminOrg, setAdminToken } from '../api';
import ReportsView from './ReportsView';
import AdminPaymentsView from './AdminPaymentsView';
import { Btn, Card, Chip, EmptyState, Field, Notice, T, type } from '../ui';
import { registerAdminPush } from '../push';

type Item = { kind: 'organizations' | 'doctors'; id: string; title: string; lines: string[] };

export default function AdminScreen() {
  const [authed, setAuthed] = useState(false);
  const [email, setEmail] = useState(''); const [pw, setPw] = useState('');
  const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const [dash, setDash] = useState<AdminDashboard | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [mode, setMode] = useState<'review' | 'branches' | 'reports' | 'payments'>('review');
  const [branches, setBranches] = useState<AdminBranch[]>([]);

  const load = useCallback(async () => {
    const [d, q, bq] = await Promise.all([adminDashboard(), adminQueues(), adminBranches('all')]);
    if (bq.ok) setBranches(bq.data.branches);
    if (!d.ok || !q.ok) { if (d.status === 401 || q.status === 401) { setAuthed(false); setAdminToken(''); setMsg('انتهت الجلسة. سجل دخول تاني.'); } else setMsg('مقدرناش التحميل.'); return; }
    setDash(d.data);
    const orgs = q.data.organizations.map((o: AdminOrg): Item => ({ kind: 'organizations', id: o.id, title: o.name, lines: [`النوع: ${o.type}`, ...o.branches.map((b) => `${b.name} · ${b.village.nameAr} · ${b.addressLine}`)] }));
    const docs = q.data.doctors.map((d2: AdminDoctor): Item => ({ kind: 'doctors', id: d2.id, title: `د. ${d2.fullName}`, lines: [d2.specialties.map((s) => s.specialty.nameAr).join('، '), d2.credentialRef ? `المرجع: ${d2.credentialRef}` : 'بدون مرجع ترخيص'].filter(Boolean) }));
    setItems([...orgs, ...docs]);
  }, []);
  useEffect(() => { if (authed) void load(); }, [authed, load]);

  async function login() {
    setBusy(true); setMsg('');
    const r = await adminLogin(email.trim(), pw);
    setBusy(false);
    if (!r.ok) { setMsg(r.status === 429 ? 'محاولات كتير. استنى شوية.' : r.status === 0 ? 'مفيش اتصال.' : 'بيانات الدخول غلط.'); return; }
    setAdminToken(r.data.accessToken); setPw(''); setAuthed(true);
    // The bell on this phone: one alert when a message arrives from the site, nothing else.
    void registerAdminPush();
  }
  async function review(it: Item, decision: 'VERIFIED' | 'REJECTED') {
    const run = async () => {
      const r = await adminReview(it.kind, it.id, decision, decision === 'VERIFIED' ? 'تمت المراجعة من تطبيق الإدارة' : 'تم الرفض من تطبيق الإدارة');
      setMsg(r.ok ? (decision === 'VERIFIED' ? 'تم التوثيق.' : 'تم الرفض.') : 'العملية فشلت.'); void load();
    };
    if (Platform.OS === 'web') { void run(); return; }
    Alert.alert(decision === 'VERIFIED' ? 'توثيق' : 'رفض', it.title, [{ text: 'لا' }, { text: 'نعم', onPress: () => void run() }]);
  }

  async function toggle(b: AdminBranch, svcId: string | null, name: string, active: boolean) {
    const run = async () => {
      const r = await adminActivation(b.organization.id, b.id, svcId, active, active ? 'تفعيل من تطبيق الإدارة' : 'إيقاف من تطبيق الإدارة');
      setMsg(r.ok ? (active ? 'تم التفعيل.' : 'تم الإيقاف.') : 'العملية رفضت. تأكد إن المنشأة والطبيب موثقين.'); void load();
    };
    if (Platform.OS === 'web') { void run(); return; }
    Alert.alert(active ? 'تفعيل' : 'إيقاف', name, [{ text: 'لا' }, { text: 'نعم', onPress: () => void run() }]);
  }

  if (!authed) return <View style={{ padding: 16, gap: 12 }}>
    <T bold size={type.h2}>دخول الإدارة</T>
    <Field label="البريد" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" />
    <Field label="كلمة المرور" value={pw} onChangeText={setPw} secureTextEntry autoCapitalize="none" />
    <Notice text={msg} /><Btn label="دخول" onPress={() => void login()} busy={busy} disabled={!email || !pw} />
  </View>;
  if (mode === 'payments') return <View style={{ flex: 1 }}><View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, padding: 16, paddingBottom: 0 }}><Chip label="مراجعة التوثيق" active={false} onPress={() => setMode('review')} /><Chip label="الدفع" active onPress={() => setMode('payments')} /></View><AdminPaymentsView onExpired={() => { setAuthed(false); setAdminToken(''); setMsg('انتهت الجلسة. سجل دخول تاني.'); }} /></View>;
  if (mode === 'reports') return <ScrollView><View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8, padding: 16, paddingBottom: 0 }}><Chip label="مراجعة التوثيق" active={false} onPress={() => setMode('review')} /><Chip label="الفروع والخدمات" active={false} onPress={() => setMode('branches')} /><Chip label="التقارير" active onPress={() => {}} /></View><ReportsView fetcher={adminReport} base="/reports" onExpired={() => { setAuthed(false); setAdminToken(''); }} /></ScrollView>;
  if (mode === 'branches') return <FlatList data={branches} keyExtractor={(b) => b.id} contentContainerStyle={{ padding: 16, gap: 12 }}
    ListHeaderComponent={<View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}><Chip label={`مراجعة التوثيق (${items.length})`} active={false} onPress={() => setMode('review')} /><Chip label={`الفروع والخدمات (${branches.filter((b) => !b.isActive || b.services.some((x) => !x.isActive)).length} محتاج تفعيل)`} active onPress={() => setMode('branches')} /><Chip label="التقارير" active={false} onPress={() => setMode('reports')} /></View>
      <T bold size={type.h2}>تفعيل الفروع والخدمات</T><Notice text={msg} />
      {!branches.length && <EmptyState title="مفيش فروع" body="الفروع تظهر هنا أول ما تتحمل." />}
    </View>}
    renderItem={({ item: b }) => <Card>
      <T bold size={type.body}>{b.name} · {b.organization.name}</T>
      <T muted>{b.village.nameAr} · {b.isActive ? 'مفعّل' : 'غير مفعّل'} · المنشأة: {b.organization.verificationStatus === 'VERIFIED' ? 'موثقة' : 'غير موثقة'}</T>
      {b.isActive ? <Btn label="إيقاف الفرع" kind="danger" onPress={() => void toggle(b, null, b.name, false)} /> : b.canActivate ? <Btn label="تفعيل الفرع" onPress={() => void toggle(b, null, b.name, true)} /> : <T muted>لا يمكن التفعيل قبل توثيق المنشأة.</T>}
      {b.services.map((sv) => <View key={sv.id} style={{ gap: 6, borderTopWidth: 1, borderTopColor: '#dce5e9', paddingTop: 8 }}>
        <T>{sv.medicalService.nameAr}{sv.doctor ? ` · د. ${sv.doctor.fullName}` : ''} · {sv.isActive ? 'مفعّلة' : 'غير مفعّلة'}</T>
        {sv.isActive ? <Btn label="إيقاف الخدمة" kind="ghost" onPress={() => void toggle(b, sv.id, sv.medicalService.nameAr, false)} />
          : sv.canActivate ? <Btn label="تفعيل الخدمة" onPress={() => void toggle(b, sv.id, sv.medicalService.nameAr, true)} />
          : <T muted>{!b.isActive ? 'فعّل الفرع الأول.' : 'الطبيب غير موثق بعد.'}</T>}
      </View>)}
    </Card>} />;
  return <FlatList data={items} keyExtractor={(i) => i.kind + i.id} contentContainerStyle={{ padding: 16, gap: 12 }}
    ListHeaderComponent={<View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}><Chip label={`مراجعة التوثيق (${items.length})`} active onPress={() => setMode('review')} /><Chip label="الدفع" active={false} onPress={() => setMode('payments')} /><Chip label={`الفروع والخدمات (${branches.filter((b) => !b.isActive || b.services.some((x) => !x.isActive)).length} محتاج تفعيل)`} active={false} onPress={() => setMode('branches')} /><Chip label="التقارير" active={false} onPress={() => setMode('reports')} /></View>
      <T bold size={type.h2}>مراجعة التوثيق</T>
      {dash && <Card><T>منشآت تنتظر: {dash.organizationsPending} · موثقة: {dash.organizationsVerified}</T><T>أطباء ينتظرون: {dash.doctorsPending}</T></Card>}
      <Notice text={msg} />
      {!items.length && <EmptyState title="مفيش حاجة في قائمة المراجعة" body="المنشآت والأطباء اللي محتاجين توثيق يظهروا هنا." />}
    </View>}
    ListFooterComponent={<View style={{ marginTop: 8 }}><Btn label="خروج" kind="ghost" onPress={async () => { await adminLogout(); setAdminToken(''); setAuthed(false); setItems([]); }} /></View>}
    renderItem={({ item }) => <Card>
      <T bold size={type.body}>{item.title}</T>{item.lines.map((l, i) => <T key={i} muted>{l}</T>)}
      <Btn label="توثيق" onPress={() => review(item, 'VERIFIED')} />
      <Btn label="رفض" kind="danger" onPress={() => review(item, 'REJECTED')} />
    </Card>} />;
}
