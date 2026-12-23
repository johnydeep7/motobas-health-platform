import { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';
import { staffCall } from '../api';
import { Btn, Card, Chip, Field, fmtTime, nextDays, Notice, T, type } from '../ui';

type Svc = {
  id: string;
  name: string;
  doctor: string | null;
  bookingMode: string;
  isActive: boolean;
  durationMinutes: number | null;
  price?: number | string | null;
};
type Rule = { id: string; weekday: number; startTime: string; endTime: string; isActive: boolean };
type Slot = { id: string; startsAt: string; capacity: number; bookedCount: number; status: string };
const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
const plusDays = (iso: string, n: number) => new Date(new Date(iso + 'T00:00:00Z').getTime() + n * 86400000).toISOString().slice(0, 10);
const hhmm = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

function useServices(base: string) {
  const [svcs, setSvcs] = useState<Svc[]>([]);
  const [sid, setSid] = useState('');
  const [err, setErr] = useState('');
  const reload = useCallback(async () => {
    const r = await staffCall(`${base}/services`);
    if (r.ok) {
      const l = r.data as Svc[];
      setSvcs(l);
      setSid((c) => c || l[0]?.id || '');
    } else setErr('مقدرناش نحمّل الخدمات.');
  }, [base]);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { svcs, sid, setSid, err, reload };
}

/** Weekly working hours + publish slots for 4 weeks. */
export function ScheduleEditor({ organizationId, branchId }: { organizationId: string; branchId: string }) {
  const base = `/organizations/${organizationId}/branches/${branchId}`;
  const { svcs, sid, setSid, err } = useServices(base);
  const [rules, setRules] = useState<Rule[]>([]);
  const [day, setDay] = useState(0);
  const [from, setFrom] = useState('10:00');
  const [to, setTo] = useState('14:00');
  const [msg, setMsg] = useState('');
  const loadRules = useCallback(async () => {
    if (!sid) return;
    const r = await staffCall(`${base}/services/${sid}/schedule/rules`);
    if (r.ok) setRules((r.data as Rule[]).filter((x) => x.isActive));
  }, [base, sid]);
  useEffect(() => {
    void loadRules();
  }, [loadRules]);
  const svc = svcs.find((s) => s.id === sid);
  async function publish() {
    const t = today();
    const r = await staffCall(`${base}/services/${sid}/schedule/slots/generate`, 'POST', { fromDate: t, toDate: plusDays(t, 27) });
    setMsg(r.ok ? 'المواعيد اتحدثت لـ 4 أسابيع قدام.' : 'مقدرناش نحدّث المواعيد.');
  }
  async function add() {
    setMsg('');
    if (!hhmm(from) || !hhmm(to)) {
      setMsg('اكتب الوقت بالشكل 10:00');
      return;
    }
    if (to <= from) {
      setMsg('وقت النهاية لازم يكون بعد البداية.');
      return;
    }
    const r = await staffCall(`${base}/services/${sid}/schedule/rules`, 'POST', {
      weekday: day,
      startTime: from,
      endTime: to,
      effectiveFrom: today(),
    });
    if (!r.ok) {
      setMsg(r.status === 409 ? 'الميعاد ده متسجل قبل كده.' : 'مقدرناش نحفظ. اتأكد إن مدة الخدمة متحددة.');
      return;
    }
    await publish();
    void loadRules();
  }
  function remove(id: string) {
    Alert.alert('حذف', 'حذف اليوم ده من مواعيد العمل؟ الحجوزات الموجودة مش هتتأثر.', [
      { text: 'لا' },
      {
        text: 'نعم',
        style: 'destructive',
        onPress: () =>
          void (async () => {
            const r = await staffCall(`${base}/services/${sid}/schedule/rules/${id}`, 'DELETE');
            if (r.ok) {
              setMsg('اتحذف.');
              void loadRules();
            } else setMsg('مقدرناش نحذف.');
          })(),
      },
    ]);
  }
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
      <T bold size={type.h2}>
        مواعيد العمل
      </T>
      <Notice text={err} />
      {!svcs.length ? (
        <T muted>مفيش خدمات في الفرع ده.</T>
      ) : (
        <>
          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
            {svcs.map((s) => (
              <Chip key={s.id} label={s.name} active={s.id === sid} onPress={() => setSid(s.id)} />
            ))}
          </View>
          {svc && (
            <T muted>مدة الكشف: {svc.durationMinutes ? `${svc.durationMinutes} دقيقة` : 'غير محددة (لازم تتحدد قبل فتح المواعيد)'}</T>
          )}
          {rules.length ? (
            rules.map((r) => (
              <Card key={r.id}>
                <T>
                  {DAYS[r.weekday]}: من {r.startTime} إلى {r.endTime}
                </T>
                <Btn label="حذف" kind="danger" onPress={() => remove(r.id)} />
              </Card>
            ))
          ) : (
            <T muted>لسه مفيش مواعيد عمل. ضيف أول يوم تحت.</T>
          )}
          <Card>
            <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
              {DAYS.map((d, i) => (
                <Chip key={d} label={d} active={i === day} onPress={() => setDay(i)} />
              ))}
            </View>
            <Field
              label="من (مثال 10:00)"
              value={from}
              onChangeText={setFrom}
              keyboardType="numbers-and-punctuation"
              autoCapitalize="none"
            />
            <Field label="إلى (مثال 14:00)" value={to} onChangeText={setTo} keyboardType="numbers-and-punctuation" autoCapitalize="none" />
            <Btn label="إضافة يوم" onPress={() => void add()} />
            <Btn label="تحديث المواعيد" kind="ghost" onPress={() => void publish()} />
          </Card>
          <Notice text={msg} />
        </>
      )}
    </ScrollView>
  );
}

/** Reception: book a patient who phoned or walked in. */
export function PhoneBooking({ organizationId, branchId }: { organizationId: string; branchId: string }) {
  const base = `/organizations/${organizationId}/branches/${branchId}`;
  const { svcs, sid, setSid, err } = useServices(base);
  const direct = svcs.filter((s) => s.bookingMode === 'DIRECT' && s.isActive);
  const cur = direct.find((s) => s.id === sid) ?? direct[0];
  const [date, setDate] = useState(today());
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slot, setSlot] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [msg, setMsg] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);
  // The patient on the phone never sees the booking page: reception records their agreement instead.
  const [attested, setAttested] = useState(false);
  useEffect(() => {
    setSlot('');
    if (!cur) {
      setSlots([]);
      return;
    }
    void (async () => {
      const r = await staffCall(`${base}/services/${cur.id}/schedule/slots?from=${date}&to=${date}`);
      setSlots(
        r.ok
          ? (r.data as Slot[]).filter((x) => x.status === 'OPEN' && x.bookedCount < x.capacity && new Date(x.startsAt) > new Date())
          : [],
      );
    })();
  }, [base, cur?.id, date]);
  async function submit() {
    setMsg('');
    setDone('');
    const p = phone
      .trim()
      .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[\s-]/g, '');
    if (name.trim().length < 2) {
      setMsg('اكتب اسم المريض.');
      return;
    }
    if (!/^\+?[0-9]{8,15}$/.test(p)) {
      setMsg('اكتب رقم موبايل صحيح.');
      return;
    }
    if (!slot || !cur) {
      setMsg('اختار ميعاد.');
      return;
    }
    if (!attested) {
      setMsg('لازم تأكد إن المريض وافق على تسجيل بياناته قبل الحجز.');
      return;
    }
    setBusy(true);
    const r = await staffCall(`/bookings${base}/phone-booking`, 'POST', {
      branchServiceId: cur.id,
      slotId: slot,
      patientName: name.trim(),
      patientPhone: p,
      consentAttested: attested,
    }); // the API issues the idempotency key
    setBusy(false);
    if (r.ok) {
      const d = r.data as { publicReference: string; manageToken?: string };
      setDone(
        `الحجز اتأكد. رقم الحجز: ${d.publicReference}${d.manageToken ? ` · رمز الإدارة للمريض: ${d.manageToken} (يظهر مرة واحدة)` : ''}`,
      );
      setName('');
      setPhone('');
      setSlot('');
    } else
      setMsg(
        r.status === 409
          ? 'الميعاد ده اتحجز، أو المريض عنده حجوزات كتير. اختار ميعاد تاني.'
          : r.status === 429
            ? 'محاولات كتير. استنى شوية.'
            : 'مقدرناش الحجز. راجع البيانات.',
      );
  }
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
      <T bold size={type.h2}>
        حجز تليفون / حضور مباشر
      </T>
      <Notice text={err} />
      {!direct.length ? (
        <T muted>مفيش خدمات بحجز مباشر في الفرع ده.</T>
      ) : (
        <>
          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
            {direct.map((s) => (
              <Chip key={s.id} label={s.name} active={s.id === cur?.id} onPress={() => setSid(s.id)} />
            ))}
          </View>
          <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
            {nextDays(7).map((d) => (
              <Chip key={d} label={d.slice(5)} active={d === date} onPress={() => setDate(d)} />
            ))}
          </View>
          {slots.length ? (
            <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
              {slots.map((s) => (
                <Chip key={s.id} label={fmtTime(s.startsAt)} active={slot === s.id} onPress={() => setSlot(s.id)} />
              ))}
            </View>
          ) : (
            <T muted>مفيش مواعيد فاضية في اليوم ده.</T>
          )}
          <Field label="اسم المريض" value={name} onChangeText={setName} />
          <Field label="موبايل المريض" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <Chip label="أخذت موافقة المريض على تسجيل بياناته وإرسال تذكير له" active={attested} onPress={() => setAttested(!attested)} />
          <Btn label="تأكيد الحجز" onPress={() => void submit()} busy={busy} />
          <Notice text={msg} />
          <Notice text={done} />
        </>
      )}
    </ScrollView>
  );
}
