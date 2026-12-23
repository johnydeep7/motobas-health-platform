import { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, ScrollView, View } from 'react-native';
import { adminPaymentDestinations, adminSetDestination, AdminDestinations } from '../api';
import { Btn, Card, Notice, T, type } from '../ui';

/** Platform admin only: where each verified clinic's online payments go. Default is the clinic's own account. */
export default function AdminPaymentsView({ onExpired }: { onExpired: () => void }) {
  const [d, setD] = useState<AdminDestinations | null>(null);
  const [msg, setMsg] = useState('');
  const load = useCallback(async () => {
    const r = await adminPaymentDestinations();
    if (r.ok) setD(r.data);
    else if (r.status === 401) onExpired();
    else setMsg('مقدرناش التحميل.');
  }, [onExpired]);
  useEffect(() => {
    void load();
  }, [load]);
  async function go(id: string, name: string, to: 'CLINIC' | 'PLATFORM') {
    const run = async () => {
      const r = await adminSetDestination(id, to);
      setMsg(r.ok ? 'تم التحويل. العيادة لازم تفعّل الدفع على الخدمات تاني.' : r.status === 400 ? 'حساب ميعاد مش متضبط.' : 'العملية فشلت.');
      void load();
    };
    if (Platform.OS === 'web' || to === 'CLINIC') {
      void run();
      return;
    }
    Alert.alert('تحويل لحساب المنصة', `فلوس ${name} هتروح لحسابك وانت اللي تحوّلها للدكتور. متأكد؟`, [
      { text: 'لا' },
      { text: 'نعم', onPress: () => void run() },
    ]);
  }
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
      <T bold size={type.h2}>
        وجهة الدفع الأونلاين
      </T>
      <Notice text={msg} />
      <T muted>
        الافتراضي: الفلوس بتروح لحساب كل عيادة. التحويل لحساب المنصة للأدمن بس.
        {d && !d.platformAccountAvailable ? ' حساب ميعاد مش متضبط.' : ''}
      </T>
      {d?.organizations.map((o) => (
        <Card key={o.id}>
          <T bold size={type.body}>
            {o.name}
          </T>
          <T muted>
            الوجهة: {o.destination === 'PLATFORM' ? 'حساب المنصة' : 'حساب العيادة'} ·{' '}
            {o.hasOwnAccount ? 'حساب العيادة متربط' : 'مفيش حساب متربط للعيادة'}
          </T>
          {o.destination === 'CLINIC' ? (
            <Btn label="تحويل لحساب المنصة" disabled={!d.platformAccountAvailable} onPress={() => void go(o.id, o.name, 'PLATFORM')} />
          ) : (
            <Btn label="رجوع لحساب العيادة" kind="ghost" onPress={() => void go(o.id, o.name, 'CLINIC')} />
          )}
        </Card>
      ))}
      {d && !d.organizations.length && <T muted>مفيش عيادات موثقة.</T>}
      <View />
    </ScrollView>
  );
}
