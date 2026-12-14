import { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { doctorMe, doctorUpdateBio, DoctorMe } from '../api';
import { Btn, Card, dayLabel, Field, fmtTime, Notice, T, type } from '../ui';

const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const VERIFY: Record<string, string> = { UNVERIFIED: 'غير موثق', PENDING: 'قيد المراجعة', VERIFIED: 'موثق', REJECTED: 'مرفوض' };

export default function DoctorScreen({ onExpired }: { onExpired: () => void }) {
  const [d, setD] = useState<DoctorMe | null>(null);
  const [state, setState] = useState<'loading' | 'none' | 'error' | 'ok'>('loading');
  const [bio, setBio] = useState(''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const r = await doctorMe();
    if (r.ok) { setD(r.data); setBio(r.data.professionalBio ?? ''); setState('ok'); }
    else if (r.status === 401) onExpired(); else if (r.status === 404) setState('none'); else setState('error');
  }, [onExpired]);
  useEffect(() => { void load(); }, [load]);

  async function saveBio() {
    setBusy(true); setMsg('');
    const r = await doctorUpdateBio(bio.trim());
    setBusy(false);
    setMsg(r.ok ? 'تم حفظ النبذة.' : 'مقدرناش نحفظ.');
    if (r.ok) void load();
  }
  if (state === 'loading') return <View style={{ padding: 16 }}><T muted>جاري التحميل...</T></View>;
  if (state === 'none') return <View style={{ padding: 16 }}><Notice text="الحساب ده مش مربوط بملف طبيب." /></View>;
  if (state === 'error' || !d) return <View style={{ padding: 16, gap: 8 }}><Notice text="مقدرناش نحمّل الملف." /><Btn label="إعادة المحاولة" onPress={() => void load()} /></View>;
  return <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
    <T bold size={type.h2}>د. {d.fullName}</T>
    <Card>
      <T>الحالة: {VERIFY[d.verification] ?? d.verification}</T>
      <T muted>{d.specialties.map((s) => s.specialty.nameAr).join('، ') || 'لا توجد تخصصات'}</T>
      {d.verification !== 'VERIFIED' && <T muted>الحجز عبر خدماتك يبدأ بعد توثيق الإدارة لملفك.</T>}
    </Card>
    <Card>
      <T bold>النبذة المهنية</T>
      <Field label="تظهر للمرضى" value={bio} onChangeText={setBio} multiline maxLength={1500} />
      <Notice text={msg} />
      <Btn label="حفظ" onPress={() => void saveBio()} busy={busy} disabled={bio.trim() === (d.professionalBio ?? '')} />
    </Card>
    <T bold size={type.h3}>جدولي</T>
    {!d.services.length && <T muted>مفيش خدمات مربوطة بيك.</T>}
    {d.services.map((sv) => <Card key={sv.id}>
      <T bold>{sv.medicalService.nameAr} · {sv.branch.organization.name} / {sv.branch.name}</T>
      <T muted>{sv.isActive && sv.branch.isActive ? 'مفعّلة' : 'غير مفعّلة بعد'} · {sv.bookingMode === 'DIRECT' ? 'حجز مباشر' : sv.bookingMode === 'REQUEST' ? 'طلب حجز' : 'تواصل فقط'}{sv.durationMinutes ? ` · ${sv.durationMinutes} دقيقة` : ''}</T>
      {sv.schedules.length ? sv.schedules.map((r) => <T key={r.id}>{DAYS[r.weekday]}: {r.startTime} إلى {r.endTime}</T>) : <T muted>لا يوجد جدول أسبوعي. تواصل مع مدير الفرع.</T>}
    </Card>)}
    <T bold size={type.h3}>المواعيد القادمة (14 يوم)</T>
    {!d.upcomingSlots.length && <T muted>مفيش مواعيد متاحة قادمة.</T>}
    {Object.entries(d.upcomingSlots.reduce<Record<string, DoctorMe['upcomingSlots']>>((acc, sl) => { const k = new Date(sl.startsAt).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }); (acc[k] ??= []).push(sl); return acc; }, {})).map(([day, list]) => <Card key={day}>
      <T bold>{dayLabel(day)}: {list.reduce((n, x) => n + x.bookedCount, 0)} محجوز من {list.reduce((n, x) => n + x.capacity, 0)}</T>
      {list.map((sl) => <T key={sl.id} muted>{fmtTime(sl.startsAt)} · محجوز {sl.bookedCount} من {sl.capacity}</T>)}
    </Card>)}
    <T muted>تعديل الجدول من صلاحية مدير الفرع.</T>
  </ScrollView>;
}
