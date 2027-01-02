import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, View } from 'react-native';
import { cancelBooking, lookupBooking, Managed, managedPrescription, PatientPrescription, queueTurn, QueueTurn } from '../api';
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
  /** «الطابور الحي»: where each of today's bookings stands, for the clinics that run a queue. */
  const [turns, setTurns] = useState<Record<string, QueueTurn>>({});
  /** «روشتتي»: the doctor's prescription on each finished visit, when the clinic has opened the feature. */
  const [rx, setRx] = useState<Record<string, PatientPrescription | null>>({});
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
    // One extra read per booking that is still in play. A clinic that does not run a queue answers `enabled: false`,
    // and a failed read is simply no line: the booking card above already says everything it knows.
    const live = await Promise.all(
      out
        .filter((row) => row.info && ['CONFIRMED', 'CHECKED_IN'].includes(row.info.status))
        .map(async (row) => [row.ref, (await queueTurn(row.ref, row.token)).data as QueueTurn] as const),
    );
    const next: Record<string, QueueTurn> = {};
    for (const [ref, turn] of live) if (turn && typeof turn === 'object' && typeof turn.enabled === 'boolean') next[ref] = turn;
    setTurns(next);
    // A prescription is only written after the visit, so only finished bookings are asked. A clinic without the
    // feature answers «closed» and the card simply shows nothing.
    const scripts = await Promise.all(
      out
        .filter((row) => row.info?.status === 'COMPLETED')
        .map(async (row) => [row.ref, (await managedPrescription(row.ref, row.token)).data?.prescription ?? null] as const),
    );
    const nextRx: Record<string, PatientPrescription | null> = {};
    for (const [ref, script] of scripts) nextRx[ref] = script;
    setRx(nextRx);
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
              {turns[item.ref]?.enabled && turns[item.ref]?.onBoard && turns[item.ref]?.state ? (
                <T bold tnum>
                  {turns[item.ref]?.state === 'NOW'
                    ? 'دورك الآن — ادخل للعيادة.'
                    : turns[item.ref]?.state === 'WAITING'
                      ? `دورك رقم ${(turns[item.ref]?.position ?? 0).toLocaleString('ar-EG')}${
                          (turns[item.ref]?.ahead ?? 0) > 0
                            ? ` · فاضل ${(turns[item.ref]?.ahead ?? 0).toLocaleString('ar-EG')} قبلك`
                            : ' · إنت أول واحد في القايمة'
                        }`
                      : turns[item.ref]?.state === 'DONE'
                        ? 'زيارتك خلصت.'
                        : 'مسجل إنك ماحضرش. لو ده مش صحيح كلم العيادة.'}
                </T>
              ) : null}
              {rx[item.ref] ? (
                <View style={{ gap: 4, paddingTop: 6 }}>
                  <T bold>الروشتة</T>
                  {rx[item.ref]!.diagnosis ? <T muted>التشخيص: {rx[item.ref]!.diagnosis}</T> : null}
                  {rx[item.ref]!.items.map((line) => (
                    <T key={line.id} tnum>
                      • {line.name}
                      {line.dose ? ` — ${line.dose}` : ''}
                      {line.duration ? ` · ${line.duration}` : ''}
                      {line.dispensed ? ' · اتصرفت' : ''}
                    </T>
                  ))}
                  {rx[item.ref]!.notes ? (
                    <T muted size={14}>
                      {rx[item.ref]!.notes}
                    </T>
                  ) : null}
                </View>
              ) : null}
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
