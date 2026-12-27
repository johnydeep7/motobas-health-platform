import { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { doctorMe, doctorReply, doctorSummary, doctorUpdateBio, staffAction, DoctorMe, DoctorSummary } from '../api';
import { Btn, Card, Field, Notice, T, arNum, dayLabel, fmtTime, priceAr, ratingWords, space, statusAr, type } from '../ui';

const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const VERIFY: Record<string, string> = { UNVERIFIED: 'غير موثق', PENDING: 'قيد المراجعة', VERIFIED: 'موثق', REJECTED: 'مرفوض' };
const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(Math.max(0, 5 - n));

/**
 * The doctor's own screen in the app: his day with «وصل» and «خلصت», his numbers with the income arithmetic he can
 * check, the patients who came back to him, what they said about him with his reply, and then his profile and hours.
 *
 * It reads the same two endpoints the web page reads, and every number comes from his own bookings only.
 */
export default function DoctorScreen({ onExpired }: { onExpired: () => void }) {
  const [d, setD] = useState<DoctorMe | null>(null);
  const [s, setS] = useState<DoctorSummary | null>(null);
  const [state, setState] = useState<'loading' | 'none' | 'error' | 'ok'>('loading');
  const [bio, setBio] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [replyFor, setReplyFor] = useState('');
  const [replyText, setReplyText] = useState('');

  const load = useCallback(async () => {
    const [me, summary] = await Promise.all([doctorMe(), doctorSummary()]);
    if (me.ok) {
      setD(me.data);
      setBio(me.data.professionalBio ?? '');
      setState('ok');
    } else if (me.status === 401) {
      onExpired();
      return;
    } else if (me.status === 404) {
      setState('none');
      return;
    } else {
      setState('error');
      return;
    }
    if (summary.ok) setS(summary.data);
  }, [onExpired]);
  useEffect(() => {
    void load();
  }, [load]);

  async function saveBio() {
    setBusy(true);
    setMsg('');
    const r = await doctorUpdateBio(bio.trim());
    setBusy(false);
    setMsg(r.ok ? 'تم حفظ النبذة.' : 'مقدرناش نحفظ.');
    if (r.ok) void load();
  }

  /** «وصل» and «خلصت» from his own day: the same two actions the desk has, for his patients only. */
  async function mark(item: DoctorSummary['today']['items'][number], action: 'check-in' | 'complete') {
    setBusy(true);
    setMsg('');
    const r = await staffAction('', item.organizationId, item.branchId, item.id, action);
    setBusy(false);
    if (!r.ok) {
      setMsg(action === 'complete' ? 'مينفعش تقفل الزيارة قبل ميعادها بأكتر من ساعة.' : 'مقدرناش نسجل الوصول.');
      return;
    }
    await load();
  }

  async function sendReply(reviewId: string) {
    setBusy(true);
    setMsg('');
    const r = await doctorReply(reviewId, replyText);
    setBusy(false);
    if (!r.ok) {
      setMsg('مقدرناش نحفظ الرد.');
      return;
    }
    setReplyFor('');
    setReplyText('');
    await load();
  }

  /** The figure as arithmetic he can check: visits, price, result. */
  function incomeLine(income: DoctorSummary['numbers']['income']) {
    if (!income.completedVisits) return 'لسه مفيش كشوف في الفترة دي.';
    if (income.basis === 'SHARE')
      return `${arNum(income.sharePercent ?? 0)}٪ من إيراد ${arNum(income.completedVisits)} كشف (${priceAr(income.revenue, 'EGP')}) = ${priceAr(income.amount, 'EGP')}`;
    if (income.unitPrice !== null)
      return `${arNum(income.completedVisits)} كشف × ${priceAr(income.unitPrice, 'EGP')} = ${priceAr(income.amount, 'EGP')}`;
    return `${arNum(income.completedVisits)} كشف بإجمالي ${priceAr(income.revenue, 'EGP')}، يعني ${priceAr(income.averagePrice ?? 0, 'EGP')} للكشف في المتوسط = ${priceAr(income.amount, 'EGP')}`;
  }

  if (state === 'loading')
    return (
      <View style={{ padding: 16 }}>
        <T muted>جاري التحميل...</T>
      </View>
    );
  if (state === 'none')
    return (
      <View style={{ padding: 16 }}>
        <Notice text="الحساب ده مش مربوط بملف طبيب." />
      </View>
    );
  if (state === 'error' || !d)
    return (
      <View style={{ padding: 16, gap: 8 }}>
        <Notice text="مقدرناش نحمّل الملف." />
        <Btn label="إعادة المحاولة" onPress={() => void load()} />
      </View>
    );

  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.md }}>
      <T bold size={type.h2}>
        د. {d.fullName.replace(/^\s*د\.?\s*/, '')}
      </T>
      <T muted>
        {d.specialties.map((x) => x.specialty.nameAr).join('، ') || 'بدون تخصص مسجل'} · {VERIFY[d.verification] ?? 'غير معروف'}
      </T>
      {s && s.doctor.branches.length > 0 && <T muted>{s.doctor.branches.map((b) => `${b.clinic} - ${b.name}`).join(' · ')}</T>}

      {s && (
        <>
          <T bold size={type.h3}>
            النهاردة
          </T>
          <T muted>
            {arNum(s.today.bookings)} حجز · {arNum(s.today.remaining)} لسه جايين · {arNum(s.today.completed)} خلصوا
          </T>
          {!s.today.items.length && <T muted>مفيش حجوزات عليك النهاردة. أول ما حد يحجز معاك هتلاقيه هنا.</T>}
          {s.today.items.map((item) => (
            <Card key={item.id}>
              <T bold>
                {item.time ? fmtTime(item.time) : 'وقت مطلوب'} · {item.patientName}
              </T>
              <T muted>
                {statusAr[item.status] ?? item.status} · {item.service} · {item.branch}
              </T>
              <T muted>
                رقم الحجز {item.publicReference} · آخر ٣ أرقام {arNum(item.phoneTail)}
              </T>
              {['PENDING', 'CONFIRMED', 'CHECKED_IN'].includes(item.status) && (
                <View style={{ flexDirection: 'row-reverse', gap: space.sm }}>
                  {item.status !== 'CHECKED_IN' && <Btn label="وصل" onPress={() => void mark(item, 'check-in')} busy={busy} />}
                  <Btn label="خلصت" onPress={() => void mark(item, 'complete')} busy={busy} />
                </View>
              )}
            </Card>
          ))}

          <T bold size={type.h3}>
            أرقامك
          </T>
          <Card>
            <T>النهاردة: {arNum(s.numbers.today.completed)} كشف</T>
            <T>آخر ٧ أيام: {arNum(s.numbers.week.completed)} كشف</T>
            <T>
              آخر {arNum(s.numbers.windowDays)} يوم: {arNum(s.numbers.month.completed)} كشف · مجاش {arNum(s.numbers.month.noShow)}
            </T>
            <T muted>
              من {arNum(s.numbers.month.distinctPatients)} مريض، {arNum(s.numbers.month.returningPatients)} رجعوا لك تاني.
            </T>
            <T muted>دخلك من الكشوف في آخر {arNum(s.numbers.windowDays)} يوم</T>
            <T bold size={type.display} tnum>
              {priceAr(s.numbers.income.amount, 'EGP')}
            </T>
            <T muted>{incomeLine(s.numbers.income)}</T>
            <T muted>
              {s.numbers.income.basis === 'SHARE'
                ? 'طريقة الحساب: نسبة متفق عليها من إيراد الكشوف'
                : 'طريقة الحساب: سعر الكشف كامل × عدد الكشوف'}
            </T>
          </Card>

          <T bold size={type.h3}>
            مرضاك ({arNum(s.patients.length)})
          </T>
          {!s.patients.length && <T muted>لسه مفيش مرضى اتكشفوا عندك.</T>}
          {s.patients.map((p) => (
            <Card key={`${p.name}-${p.phoneTail}`}>
              <T bold>
                {p.name}
                {p.visits >= 2 ? ` · رجع لك ${arNum(p.visits)} مرات` : ''}
              </T>
              <T muted>
                {p.visits >= 2 ? `آخر زيارة: ${p.lastVisit ? dayLabel(p.lastVisit.slice(0, 10)) : '—'}` : 'أول زيارة'} · آخر ٣ أرقام{' '}
                {arNum(p.phoneTail)}
              </T>
            </Card>
          ))}

          <T bold size={type.h3}>
            تقييمات المرضى
          </T>
          {!s.reviews.count && <T muted>لسه محدش قيّمك. المريض بيقيّم بعد الزيارة من صفحة متابعة حجزه.</T>}
          {!!s.reviews.count && (
            <T muted>
              {arNum(s.reviews.count)} تقييم · المتوسط {ratingWords(s.reviews.average)} من خمس
            </T>
          )}
          {s.reviews.items.map((r) => (
            <Card key={r.id}>
              <T bold>
                {stars(r.rating)} · {r.patientLabel}
              </T>
              {r.comment ? <T>{r.comment}</T> : null}
              {r.replyText ? (
                <T muted>ردك: {r.replyText}</T>
              ) : replyFor === r.id ? (
                <>
                  <Field label="ردك" value={replyText} onChangeText={setReplyText} multiline maxLength={600} />
                  <View style={{ flexDirection: 'row-reverse', gap: space.sm }}>
                    <Btn label="حفظ الرد" onPress={() => void sendReply(r.id)} busy={busy} disabled={!replyText.trim()} />
                    <Btn
                      label="إلغاء"
                      onPress={() => {
                        setReplyFor('');
                        setReplyText('');
                      }}
                    />
                  </View>
                </>
              ) : (
                <Btn
                  label="رد على التقييم"
                  onPress={() => {
                    setReplyFor(r.id);
                    setReplyText('');
                  }}
                />
              )}
            </Card>
          ))}
        </>
      )}

      <T bold size={type.h3}>
        بياناتك
      </T>
      <Card>
        <Field label="النبذة (تظهر للمرضى)" value={bio} onChangeText={setBio} multiline maxLength={1500} />
        <Notice text={msg} />
        <Btn label="حفظ" onPress={() => void saveBio()} busy={busy} disabled={bio.trim() === (d.professionalBio ?? '')} />
      </Card>

      <T bold size={type.h3}>
        خدماتك ومواعيدك
      </T>
      {!d.services.length && <T muted>مفيش خدمات مربوطة بيك.</T>}
      {d.services.map((sv) => (
        <Card key={sv.id}>
          <T bold>
            {sv.medicalService.nameAr} · {sv.branch.organization.name} / {sv.branch.name}
          </T>
          <T muted>
            {sv.isActive && sv.branch.isActive ? 'مفعّلة' : 'غير مفعّلة بعد'} ·{' '}
            {sv.bookingMode === 'DIRECT' ? 'حجز مباشر' : sv.bookingMode === 'REQUEST' ? 'طلب حجز' : 'تواصل فقط'}
            {sv.durationMinutes ? ` · ${sv.durationMinutes} دقيقة` : ''}
          </T>
          {sv.schedules.length ? (
            sv.schedules.map((r) => (
              <T key={r.id}>
                {DAYS[r.weekday]}: {r.startTime} إلى {r.endTime}
              </T>
            ))
          ) : (
            <T muted>لا يوجد جدول أسبوعي. تواصل مع مدير الفرع.</T>
          )}
        </Card>
      ))}

      <T bold size={type.h3}>
        المواعيد القادمة (14 يوم)
      </T>
      {!d.upcomingSlots.length && <T muted>مفيش مواعيد متاحة قادمة.</T>}
      {Object.entries(
        d.upcomingSlots.reduce<Record<string, DoctorMe['upcomingSlots']>>((acc, sl) => {
          const k = new Date(sl.startsAt).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
          (acc[k] ??= []).push(sl);
          return acc;
        }, {}),
      ).map(([day, list]) => (
        <Card key={day}>
          <T bold>
            {dayLabel(day)}: {list.reduce((n, x) => n + x.bookedCount, 0)} محجوز من {list.reduce((n, x) => n + x.capacity, 0)}
          </T>
          {list.map((sl) => (
            <T key={sl.id} muted>
              {fmtTime(sl.startsAt)} · محجوز {sl.bookedCount} من {sl.capacity}
            </T>
          ))}
        </Card>
      ))}
      <T muted>تعديل الجدول من صلاحية مدير الفرع.</T>
    </ScrollView>
  );
}
