import { useCallback, useEffect, useState } from 'react';
import { Image, Linking, ScrollView, View } from 'react-native';
import { Clinic, getClinic, Service } from '../api';
import { Btn, Card, colors, Notice, T } from '../ui';

const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const CATEGORY: Record<string, string> = { CONSULTATION: 'كشف', LAB_TEST: 'تحليل', RADIOLOGY_EXAM: 'أشعة', OTHER: 'خدمة' };
const blockLabel = (h: { opensAt: string; closesAt: string }) => `${clock(h.opensAt)} إلى ${clock(h.closesAt)}`;
const clock = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); if (!Number.isFinite(h)) return hhmm; const sfx = h < 12 ? 'ص' : 'م'; return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${sfx}`; };
const cairoToday = () => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', weekday: 'short' }).format(new Date()));

/** One clinic's public page on the phone: what the clinic published about itself, its doctors and its services. */
export default function ClinicScreen({ branchId, onBack, onBook }: { branchId: string; onBack: () => void; onBook: (s: Service) => void }) {
  const [c, setC] = useState<Clinic | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  const load = useCallback(async () => {
    const r = await getClinic(branchId);
    if (r.ok) { setC(r.data); setState('ok'); } else setState('error');
  }, [branchId]);
  useEffect(() => { void load(); }, [load]);

  if (state === 'loading') return <View style={{ padding: 16 }}><T muted>جاري التحميل...</T></View>;
  if (state === 'error' || !c) return <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
    <Btn label="رجوع" kind="ghost" onPress={onBack} />
    <Notice text="تعذر تحميل بيانات العيادة. لو الصفحة مش منشورة، الإدارة لسه ما وثّقتش العيادة أو الفرع مش مفعّل." />
    <Btn label="إعادة المحاولة" onPress={() => void load()} />
  </ScrollView>;

  const today = cairoToday();
  const todayHours = c.hours.filter((h) => h.weekday === today);
  const mapUrl = c.latitude !== null && c.longitude !== null
    ? `https://www.google.com/maps/search/?api=1&query=${c.latitude}%2C${c.longitude}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${c.organization.name} ${c.addressLine} ${c.village.nameAr} مطوبس`)}`;
  const asService = (s: Clinic['services'][number]): Service => ({
    id: s.id, bookingMode: s.bookingMode as Service['bookingMode'],
    medicalService: { nameAr: s.medicalService.nameAr, category: s.medicalService.category },
    branch: { id: c.id, name: c.name, phone: c.phone, organizationId: c.organization.id, village: { nameAr: c.village.nameAr }, organization: { name: c.organization.name } },
    doctor: s.doctor ? { fullName: s.doctor.fullName } : null,
    nextSlotAt: s.nextSlotAt, onlinePaymentAvailable: s.onlinePaymentAvailable, price: s.price,
  });

  return <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
    <Btn label="رجوع" kind="ghost" onPress={onBack} />
    <Card>
      <View style={{ flexDirection: 'row-reverse', gap: 12, alignItems: 'center' }}>
        {c.organization.logoUrl ? <Image source={{ uri: c.organization.logoUrl }} accessibilityLabel={`شعار ${c.organization.name}`} style={{ width: 60, height: 60, borderRadius: 16, backgroundColor: colors.wash }} /> : null}
        <View style={{ flex: 1 }}>
          <T bold size={20}>{c.organization.name}</T>
          <T muted>{c.name} · {c.village.nameAr}، مركز {c.village.district.nameAr}</T>
          <T muted size={13}>موثّق من الإدارة</T>
        </View>
      </View>
      <T bold size={15}>النهاردة: {todayHours.length ? todayHours.map(blockLabel).join('، ') : 'المواعيد مش مسجلة. كلم العيادة.'}</T>
      <T>{c.addressLine}</T>
      {c.directions ? <T muted>{c.directions}</T> : null}
    </Card>

    {c.photoUrls.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {c.photoUrls.map((url) => <Image key={url} source={{ uri: url }} accessibilityLabel={`صورة من ${c.organization.name}`} style={{ width: 220, height: 150, borderRadius: 14, backgroundColor: colors.wash }} />)}
    </ScrollView>}

    <View style={{ flexDirection: 'row-reverse', gap: 8 }}>
      {c.phone ? <Btn label="اتصل" onPress={() => void Linking.openURL(`tel:${c.phone}`)} /> : null}
      <Btn label="الموقع على الخريطة" kind="ghost" onPress={() => void Linking.openURL(mapUrl)} />
    </View>

    {c.organization.description ? <Card><T bold>عن العيادة</T><T>{c.organization.description}</T></Card> : null}

    <Card>
      <T bold>مواعيد العمل</T>
      {c.hours.length ? DAYS.map((day, idx) => {
        const blocks = c.hours.filter((h) => h.weekday === idx);
        return <T key={day} bold={idx === today} muted={idx !== today}>{day}: {blocks.length ? blocks.map(blockLabel).join('، ') : 'مش مسجل'}</T>;
      }) : <T muted>العيادة لسه ما سجلتش مواعيد العمل.</T>}
    </Card>

    {c.doctors.length > 0 && <Card>
      <T bold>الأطباء</T>
      {c.doctors.map((d) => <View key={d.id} style={{ gap: 2, marginTop: 6 }}>
        <T bold>د. {d.fullName}</T>
        {d.specialties.length ? <T muted size={14}>{d.specialties.join('، ')}</T> : null}
        {d.professionalBio ? <T size={14}>{d.professionalBio}</T> : null}
      </View>)}
    </Card>}

    <T bold size={18}>الخدمات والحجز</T>
    {!c.services.length && <Notice text="مفيش خدمات متاحة للحجز في العيادة دي دلوقتي." />}
    {c.services.map((s) => <Card key={s.id}>
      <T bold size={17}>{s.medicalService.nameAr}{s.doctor ? ` · د. ${s.doctor.fullName}` : ''}</T>
      <T muted>{CATEGORY[s.medicalService.category] ?? 'خدمة'} · {s.price !== null ? `${s.price} جنيه` : 'السعر مش مؤكد، اسأل العيادة'}</T>
      {s.bookingMode === 'DIRECT' ? <T muted>{s.nextSlotAt ? `أقرب ميعاد: ${new Date(s.nextSlotAt).toLocaleString('ar-EG', { weekday: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' })}` : 'مفيش مواعيد فاضية دلوقتي'}</T> : null}
      {s.bookingMode === 'CONTACT_ONLY'
        ? (c.phone ? <Btn label="اتصال" kind="ghost" onPress={() => void Linking.openURL(`tel:${c.phone}`)} /> : <T muted>تواصل مباشر مع العيادة</T>)
        : <Btn label={s.bookingMode === 'DIRECT' ? 'احجز موعد' : 'اطلب حجز'} onPress={() => onBook(asService(s))} />}
    </Card>)}
  </ScrollView>;
}
