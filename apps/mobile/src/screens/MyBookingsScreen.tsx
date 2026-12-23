import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, View } from 'react-native';
import { cancelBooking, lookupBooking, Managed } from '../api';
import { clearPatient, loadBookings, loadPatient, removeBooking, SavedBooking, SavedPatient } from '../storage';
import { Btn, Card, EmptyState, fmtDateTime, Notice, statusAr, T } from '../ui';
import { LegalLinks, MedicalNotice } from '../legal';
import PrivacyScreen from './PrivacyScreen';

type Row = SavedBooking & { info?: Managed; error?: boolean };

export default function MyBookingsScreen() {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [failed, setFailed] = useState(0);
  /** The name and number this phone remembers for the booking form, so the person can see and clear them. */
  const [patient, setPatient] = useState<SavedPatient | null>(null);
  /** The patient's own data page: what is kept, what gets erased, and the erase itself. */
  const [privacy, setPrivacy] = useState(false);
  const refresh = useCallback(async () => {
    setBusy(true);
    const saved = await loadBookings();
    const out = await Promise.all(
      saved.map(async (b): Promise<Row> => {
        const r = await lookupBooking(b.ref, b.token);
        return r.ok ? { ...b, info: r.data } : { ...b, error: true };
      }),
    );
    setRows(out);
    setFailed(out.filter((r) => r.error).length);
    setBusy(false);
    setPatient(await loadPatient());
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  function cancel(b: Row) {
    Alert.alert('إلغاء الحجز', `إلغاء الحجز ${b.ref}؟`, [
      { text: 'لا' },
      {
        text: 'نعم، إلغاء',
        style: 'destructive',
        onPress: async () => {
          const r = await cancelBooking(b.ref, b.token);
          setMsg(r.ok ? 'اتلغى الحجز.' : 'مقدرناش نلغيه.');
          void refresh();
        },
      },
    ]);
  }
  if (privacy)
    return (
      <PrivacyScreen
        onBack={() => {
          setPrivacy(false);
          void refresh();
        }}
        onChanged={() => void refresh()}
      />
    );
  return (
    <FlatList
      data={rows}
      keyExtractor={(r) => r.ref}
      refreshing={busy}
      onRefresh={() => void refresh()}
      contentContainerStyle={{ padding: 16, gap: 12 }}
      ListHeaderComponent={
        <>
          <Notice text={msg} />
          {failed > 0 ? <Notice text="بعض الحجوزات مش قادرين نحدّثها دلوقتي. اسحب لتحت عشان نحاول تاني." /> : null}
          {patient ? (
            <Card>
              <T bold>بياناتك المحفوظة</T>
              <T>
                {patient.name} · {patient.phone}
              </T>
              <T muted size={14}>
                محفوظة على الجهاز ده بس، وبتتملا لوحدها في الحجز الجاي. تقدر تعدّلها في أي حجز جديد قبل ما تأكده.
              </T>
              <Btn
                label="امسح بياناتي من الجهاز"
                kind="ghost"
                onPress={() =>
                  Alert.alert('مسح بياناتك', 'هيتشال اسمك ورقمك من الجهاز ده، وهتكتبهم تاني في الحجز الجاي. الحجوزات نفسها مش هتتأثر.', [
                    { text: 'لا' },
                    {
                      text: 'امسح',
                      style: 'destructive',
                      onPress: () => {
                        void clearPatient().then(() => setPatient(null));
                      },
                    },
                  ])
                }
              />
            </Card>
          ) : null}
        </>
      }
      ListEmptyComponent={
        busy ? undefined : (
          <EmptyState
            title="مفيش حجوزات محفوظة على الموبايل ده."
            body="لما تحجز ميعاد، بيظهر هنا برقمه وحالته، وتقدر تلغي أو تتابع من غير ما تدخل على حاجة تانية."
          />
        )
      }
      ListFooterComponent={
        <View style={{ gap: 12, paddingTop: 8 }}>
          <MedicalNotice />
          <Btn label="الخصوصية وبياناتي" kind="ghost" onPress={() => setPrivacy(true)} />
          <LegalLinks />
        </View>
      }
      renderItem={({ item }) => (
        <Card>
          <T bold>{item.ref}</T>
          {item.info ? (
            <>
              <T>{statusAr[item.info.status] ?? item.info.status}</T>
              <T muted tnum>
                {item.info.confirmedStartAt
                  ? `الميعاد: ${fmtDateTime(item.info.confirmedStartAt)}`
                  : item.info.preferredStartAt
                    ? `الوقت المفضل: ${fmtDateTime(item.info.preferredStartAt)}`
                    : ''}
              </T>
              {['PENDING', 'CONFIRMED'].includes(item.info.status) && (
                <Btn label="إلغاء الحجز" kind="danger" onPress={() => cancel(item)} />
              )}
            </>
          ) : (
            <>
              <T muted>الرمز انتهت صلاحيته أو الحجز مش موجود. لو محتاج رمز جديد كلم العيادة.</T>
              <Btn label="شيل من القائمة" kind="ghost" onPress={() => void removeBooking(item.ref).then(refresh)} />
            </>
          )}
        </Card>
      )}
    />
  );
}
