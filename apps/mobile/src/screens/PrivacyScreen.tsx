import { useCallback, useEffect, useState } from 'react';
import { Alert, ScrollView } from 'react-native';
import { eraseBooking } from '../api';
import { clearBookings, clearPatient, loadBookings, SavedBooking } from '../storage';
import { LegalLinks } from '../legal';
import { Btn, Card, Notice, T, type } from '../ui';

/**
 * The patient's own page for their data, and the only place in the app where anything is deleted.
 *
 * A patient has no account, so the proof that the data is theirs is the management token the app already holds for
 * each booking it made. Every saved booking is erased one at a time; a booking whose token has expired is reported
 * as it is, rather than pretended away.
 */
export default function PrivacyScreen({ onBack, onChanged }: { onBack: () => void; onChanged?: () => void }) {
  const [saved, setSaved] = useState<SavedBooking[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [done, setDone] = useState(false);

  const load = useCallback(async () => {
    setSaved(await loadBookings());
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function erase() {
    setBusy(true);
    setMsg('');
    let erased = 0;
    const failed: string[] = [];
    for (const booking of saved) {
      const r = await eraseBooking(booking.ref, booking.token);
      if (r.ok) erased += 1;
      else failed.push(booking.ref);
    }
    if (erased > 0) {
      await clearBookings();
      await clearPatient();
    }
    setBusy(false);
    setDone(erased > 0);
    setMsg(
      [
        erased > 0 ? `اتمسحت بياناتك من ${erased} حجز. الحجز نفسه لسه عند العيادة برقمه وميعاده من غير اسمك ورقمك.` : '',
        failed.length > 0
          ? `فيه ${failed.length} حجز مش قادرين نمسحه من هنا لأن رمزه انتهى (${failed.join('، ')}). كلم العيادة وهيتمسح من عندهم.`
          : '',
        erased === 0 && failed.length === 0 ? 'مفيش حجوزات محفوظة على الموبايل ده، فمفيش حاجة تتمسح.' : '',
      ]
        .filter(Boolean)
        .join(' '),
    );
    await load();
    onChanged?.();
  }

  function confirm() {
    Alert.alert(
      'مسح بياناتك',
      'هنمسح اسمك ورقم موبايلك من الحجوزات اللي اتعملت من الموبايل ده. الحجز بيفضل عند العيادة برقمه وميعاده من غير بياناتك، والحجز الجاي مش هيتلغي. تحب نكمل؟',
      [{ text: 'لا' }, { text: 'امسح بياناتي', style: 'destructive', onPress: () => void erase() }],
    );
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
      <T bold size={type.h2}>
        الخصوصية وبياناتك
      </T>
      <Card>
        <T>بنحتفظ باسمك ورقم موبايلك عشان الحجز يوصل للعيادة وتعرف تتابعه. الحجز مش محتاج حساب، ومفيش رقم قومي ولا تاريخ مرضي في الحجز.</T>
        <T muted>تقدر تمسح بياناتك من هنا في أي وقت، من غير ما تكلم حد.</T>
      </Card>

      <Card>
        <T bold>لو مسحت بياناتك:</T>
        <T>• اسمك ورقم موبايلك يتمسحوا من الحجوزات اللي اتعملت من الموبايل ده.</T>
        <T>• الحجز نفسه بيفضل عند العيادة برقمه وميعاده وحالته، من غير اسمك ورقمك، عشان سجلات العيادة.</T>
        <T>• الحجز الجاي مش بيتلغي. لو مش هتروح، الغيه الأول من «حجوزاتي».</T>
        <T>• أي رسالة تذكير متأخرة بتتلغي، ومش هتوصلك رسائل تخص الحجز ده تاني.</T>
      </Card>

      {saved.length > 0 ? (
        <Card>
          <T bold>الحجوزات المحفوظة على الموبايل ده: {saved.length}</T>
          {saved.map((b) => (
            <T key={b.ref} muted>
              {b.ref}
            </T>
          ))}
        </Card>
      ) : (
        <Notice text="مفيش حجوزات محفوظة على الموبايل ده." />
      )}

      <Notice text={msg} />
      {!done && saved.length > 0 && <Btn label="امسح بياناتي" kind="danger" onPress={confirm} busy={busy} />}
      {done && <Btn label="رجوع لحجوزاتي" kind="ghost" onPress={onBack} />}

      <T muted size={type.small}>
        الصفحات الرسمية اللي فيها كل التفاصيل:
      </T>
      <LegalLinks />
    </ScrollView>
  );
}
