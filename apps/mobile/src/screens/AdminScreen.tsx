import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Platform, ScrollView, View } from 'react-native';
import {
  adminActivation,
  adminBranches,
  AdminBranch,
  adminDashboard,
  adminLogin,
  adminLogout,
  adminQueues,
  adminReport,
  adminReview,
  AdminDashboard,
  AdminDoctor,
  AdminOrg,
  setAdminToken,
} from '../api';
import ReportsView from './ReportsView';
import { ADMIN_RECOVERY, LoginField, LoginScaffold, LoginSubmit, RevealToggle } from '../login';
import AdminPaymentsView from './AdminPaymentsView';
import { Btn, Card, Chip, ChipRow, EmptyState, Field, Notice, T, arNum, colors, space, type } from '../ui';
import { registerAdminPush } from '../push';

type Item = { kind: 'organizations' | 'doctors'; id: string; title: string; lines: string[] };

export default function AdminScreen() {
  const [authed, setAuthed] = useState(false);
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState('');
  // The refusal belongs under the password it is about; anything else the door says stays in the notice.
  const [pwError, setPwError] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dash, setDash] = useState<AdminDashboard | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [mode, setMode] = useState<'review' | 'branches' | 'reports' | 'payments'>('review');
  const [branches, setBranches] = useState<AdminBranch[]>([]);

  const load = useCallback(async () => {
    const [d, q, bq] = await Promise.all([adminDashboard(), adminQueues(), adminBranches('all')]);
    if (bq.ok) setBranches(bq.data.branches);
    if (!d.ok || !q.ok) {
      if (d.status === 401 || q.status === 401) {
        setAuthed(false);
        setAdminToken('');
        setMsg('انتهت الجلسة. سجل دخول تاني.');
      } else setMsg('مقدرناش التحميل.');
      return;
    }
    setDash(d.data);
    const orgs = q.data.organizations.map((o: AdminOrg): Item => ({
      kind: 'organizations',
      id: o.id,
      title: o.name,
      lines: [`النوع: ${o.type}`, ...o.branches.map((b) => `${b.name} · ${b.village.nameAr} · ${b.addressLine}`)],
    }));
    const docs = q.data.doctors.map((d2: AdminDoctor): Item => ({
      kind: 'doctors',
      id: d2.id,
      title: `د. ${d2.fullName}`,
      lines: [
        d2.specialties.map((s) => s.specialty.nameAr).join('، '),
        d2.credentialRef ? `المرجع: ${d2.credentialRef}` : 'بدون مرجع ترخيص',
      ].filter(Boolean),
    }));
    setItems([...orgs, ...docs]);
  }, []);
  useEffect(() => {
    if (authed) void load();
  }, [authed, load]);

  async function login() {
    setBusy(true);
    setMsg('');
    setPwError('');
    const r = await adminLogin(email.trim(), pw);
    setBusy(false);
    if (!r.ok) {
      setPwError(r.status === 429 ? 'محاولات كتير. استنى شوية.' : r.status === 0 ? 'مفيش اتصال.' : 'بيانات الدخول غلط.');
      return;
    }
    setAdminToken(r.data.accessToken);
    setPw('');
    setAuthed(true);
    // The bell on this phone: one alert when a message arrives from the site, nothing else.
    void registerAdminPush();
  }
  async function review(it: Item, decision: 'VERIFIED' | 'REJECTED') {
    const run = async () => {
      const r = await adminReview(
        it.kind,
        it.id,
        decision,
        decision === 'VERIFIED' ? 'تمت المراجعة من تطبيق الإدارة' : 'تم الرفض من تطبيق الإدارة',
      );
      setMsg(r.ok ? (decision === 'VERIFIED' ? 'تم التوثيق.' : 'تم الرفض.') : 'العملية فشلت.');
      void load();
    };
    if (Platform.OS === 'web') {
      void run();
      return;
    }
    Alert.alert(decision === 'VERIFIED' ? 'توثيق' : 'رفض', it.title, [{ text: 'لا' }, { text: 'نعم', onPress: () => void run() }]);
  }

  async function toggle(b: AdminBranch, svcId: string | null, name: string, active: boolean) {
    const run = async () => {
      const r = await adminActivation(b.organization.id, b.id, svcId, active, active ? 'تفعيل من تطبيق الإدارة' : 'إيقاف من تطبيق الإدارة');
      setMsg(r.ok ? (active ? 'تم التفعيل.' : 'تم الإيقاف.') : 'العملية رفضت. تأكد إن المنشأة والطبيب موثقين.');
      void load();
    };
    if (Platform.OS === 'web') {
      void run();
      return;
    }
    Alert.alert(active ? 'تفعيل' : 'إيقاف', name, [{ text: 'لا' }, { text: 'نعم', onPress: () => void run() }]);
  }

  // A count of zero is never printed: Arabic-Indic zero is a dot («٠»), which reads as a stray mark rather than a
  // number. The site and the first screen already drop an empty count instead of writing a zero, so the chip loses its
  // parenthetical and the dashboard line loses the figure.
  const pendingBranches = branches.filter((b) => !b.isActive || b.services.some((x) => !x.isActive)).length;
  const reviewLabel = items.length ? `مراجعة التوثيق (${arNum(items.length)})` : 'مراجعة التوثيق';
  const branchesLabel = pendingBranches ? `الفروع والخدمات (${arNum(pendingBranches)} محتاج تفعيل)` : 'الفروع والخدمات';
  if (!authed)
    return (
      <LoginScaffold title="دخول الإدارة" intro="مراجعة التوثيق والفروع والتقارير." recovery={ADMIN_RECOVERY}>
        <LoginField
          label="البريد"
          kind="person"
          value={email}
          onChangeText={setEmail}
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
          error={pwError || undefined}
        />
        <RevealToggle show={show} onPress={() => setShow(!show)} />
        <Notice text={msg} />
        <LoginSubmit label="دخول" busy={busy} disabled={!email || !pw} onPress={() => void login()} />
      </LoginScaffold>
    );
  if (mode === 'payments')
    return (
      <View style={{ flex: 1 }}>
        <View style={{ paddingHorizontal: 16, paddingTop: 16 }}>
          <ChipRow>
            <Chip label="مراجعة التوثيق" active={false} onPress={() => setMode('review')} />
            <Chip label="الدفع" active onPress={() => setMode('payments')} />
          </ChipRow>
        </View>
        <AdminPaymentsView
          onExpired={() => {
            setAuthed(false);
            setAdminToken('');
            setMsg('انتهت الجلسة. سجل دخول تاني.');
          }}
        />
      </View>
    );
  if (mode === 'reports')
    return (
      <ScrollView>
        <View style={{ paddingHorizontal: 16, paddingTop: 16 }}>
          <ChipRow>
            <Chip label="مراجعة التوثيق" active={false} onPress={() => setMode('review')} />
            <Chip label="الفروع والخدمات" active={false} onPress={() => setMode('branches')} />
            <Chip label="التقارير" active onPress={() => setMode('reports')} />
          </ChipRow>
        </View>
        <ReportsView
          fetcher={adminReport}
          base="/reports"
          onExpired={() => {
            setAuthed(false);
            setAdminToken('');
          }}
        />
      </ScrollView>
    );
  if (mode === 'branches')
    return (
      <FlatList
        data={branches}
        keyExtractor={(b) => b.id}
        contentContainerStyle={{ padding: 16, gap: 12 }}
        ListHeaderComponent={
          <View style={{ gap: space.md }}>
            <ChipRow>
              <Chip label={reviewLabel} active={false} onPress={() => setMode('review')} />
              <Chip label={branchesLabel} active onPress={() => setMode('branches')} />
              <Chip label="التقارير" active={false} onPress={() => setMode('reports')} />
            </ChipRow>
            <T bold size={type.h2}>
              تفعيل الفروع والخدمات
            </T>
            <Notice text={msg} />
            {!branches.length && <EmptyState title="مفيش فروع" body="الفروع تظهر هنا أول ما تتحمل." />}
          </View>
        }
        renderItem={({ item: b }) => (
          <Card>
            <T bold size={type.body}>
              {b.name} · {b.organization.name}
            </T>
            <T muted>
              {b.village.nameAr} · {b.isActive ? 'مفعّل' : 'غير مفعّل'} · المنشأة:{' '}
              {b.organization.verificationStatus === 'VERIFIED' ? 'موثقة' : 'غير موثقة'}
            </T>
            {b.isActive ? (
              <Btn label="إيقاف الفرع" kind="danger" onPress={() => void toggle(b, null, b.name, false)} />
            ) : b.canActivate ? (
              <Btn label="تفعيل الفرع" onPress={() => void toggle(b, null, b.name, true)} />
            ) : (
              <T muted>لا يمكن التفعيل قبل توثيق المنشأة.</T>
            )}
            {b.services.map((sv) => (
              <View key={sv.id} style={{ gap: space.sm, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 8 }}>
                <T>
                  {sv.medicalService.nameAr}
                  {sv.doctor ? ` · د. ${sv.doctor.fullName}` : ''} · {sv.isActive ? 'مفعّلة' : 'غير مفعّلة'}
                </T>
                {sv.isActive ? (
                  <Btn label="إيقاف الخدمة" kind="ghost" onPress={() => void toggle(b, sv.id, sv.medicalService.nameAr, false)} />
                ) : sv.canActivate ? (
                  <Btn label="تفعيل الخدمة" onPress={() => void toggle(b, sv.id, sv.medicalService.nameAr, true)} />
                ) : (
                  <T muted>{!b.isActive ? 'فعّل الفرع الأول.' : 'الطبيب غير موثق بعد.'}</T>
                )}
              </View>
            ))}
          </Card>
        )}
      />
    );
  return (
    <FlatList
      data={items}
      keyExtractor={(i) => i.kind + i.id}
      contentContainerStyle={{ padding: 16, gap: 12 }}
      ListHeaderComponent={
        <View style={{ gap: space.md }}>
          <ChipRow>
            <Chip label={reviewLabel} active onPress={() => setMode('review')} />
            <Chip label="الدفع" active={false} onPress={() => setMode('payments')} />
            <Chip label={branchesLabel} active={false} onPress={() => setMode('branches')} />
            <Chip label="التقارير" active={false} onPress={() => setMode('reports')} />
          </ChipRow>
          <T bold size={type.h2}>
            مراجعة التوثيق
          </T>
          {dash && (
            <Card>
              <T>
                {[
                  dash.organizationsPending ? `منشآت تنتظر: ${arNum(dash.organizationsPending)}` : null,
                  dash.organizationsVerified ? `موثقة: ${arNum(dash.organizationsVerified)}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ') || 'مفيش منشآت على المنصة لسه.'}
              </T>
              {dash.doctorsPending ? <T>أطباء ينتظرون: {arNum(dash.doctorsPending)}</T> : null}
            </Card>
          )}
          <Notice text={msg} />
          {!items.length && <EmptyState title="مفيش حاجة في قائمة المراجعة" body="المنشآت والأطباء اللي محتاجين توثيق يظهروا هنا." />}
        </View>
      }
      ListFooterComponent={
        <View style={{ marginTop: 8 }}>
          <Btn
            label="خروج"
            kind="ghost"
            onPress={async () => {
              await adminLogout();
              setAdminToken('');
              setAuthed(false);
              setItems([]);
            }}
          />
        </View>
      }
      renderItem={({ item }) => (
        <Card>
          <T bold size={type.body}>
            {item.title}
          </T>
          {item.lines.map((l, i) => (
            <T key={i} muted>
              {l}
            </T>
          ))}
          <Btn label="توثيق" onPress={() => review(item, 'VERIFIED')} />
          <Btn label="رفض" kind="danger" onPress={() => review(item, 'REJECTED')} />
        </Card>
      )}
    />
  );
}
