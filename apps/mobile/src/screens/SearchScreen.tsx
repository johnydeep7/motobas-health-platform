import { useCallback, useEffect, useState } from 'react';
import { FlatList, Linking, View } from 'react-native';
import { listVillages, searchServices, Service, Village } from '../api';
import { Btn, Card, Chip, Field, Notice, T } from '../ui';

export default function SearchScreen({ onBook, onClinic }: { onBook: (s: Service) => void; onClinic: (branchId: string) => void }) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<Service[]>([]);
  const [villages, setVillages] = useState<Village[]>([]);
  const [villageId, setVillageId] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const run = useCallback(async (text: string, vid = '') => {
    setBusy(true); setMsg('');
    const r = await searchServices(text.trim(), vid || undefined);
    setBusy(false);
    if (r.ok) { setItems(r.data.items); if (!r.data.items.length) setMsg('مفيش نتائج. جرّب كلمة تانية.'); } else setMsg(r.status === 0 ? 'مفيش اتصال بالسيرفر.' : 'تعذر تحميل النتائج.');
  }, []);
  useEffect(() => { void listVillages().then((r) => { if (r.ok) setVillages(r.data.items); }); }, []);
  // Search as you type (debounced) so there is no extra tap; light on slow networks.
  useEffect(() => { const t = setTimeout(() => void run(q, villageId), 450); return () => clearTimeout(t); }, [q, villageId, run]);
  return <FlatList data={items} keyExtractor={(i) => i.id} contentContainerStyle={{ padding: 16, gap: 12 }} refreshing={busy} onRefresh={() => void run(q, villageId)}
    ListHeaderComponent={<View style={{ gap: 10 }}>
      <Field label="ابحث عن طبيب أو خدمة أو معمل" value={q} onChangeText={setQ} placeholder="مثال: باطنة" returnKeyType="search" onSubmitEditing={() => void run(q, villageId)} />
      {villages.length > 0 ? <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}><Chip label="كل مطوبس وضواحيها" active={!villageId} onPress={() => setVillageId('')} />{villages.map((v) => <Chip key={v.id} label={v.nameAr} active={villageId === v.id} onPress={() => setVillageId(villageId === v.id ? '' : v.id)} />)}</View> : null}
      <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>{['باطنة', 'أطفال', 'نساء وتوليد', 'أسنان', 'تحاليل', 'أشعة'].map((k) => <Chip key={k} label={k} active={q === k} onPress={() => setQ(q === k ? '' : k)} />)}</View>
      {busy && !items.length ? <T muted>جاري التحميل...</T> : null}
      <Notice text={msg} />
    </View>}
    renderItem={({ item }) => <Card>
      <T bold size={17}>{item.medicalService.nameAr}</T>
      <T muted>{item.branch.organization.name} · {item.branch.name}</T>
      <T muted>{item.branch.village.nameAr}{item.doctor ? ` · د. ${item.doctor.fullName}` : ''}</T>
      {item.bookingMode === 'DIRECT' ? <T muted>{item.nextSlotAt ? `أقرب ميعاد: ${new Date(item.nextSlotAt).toLocaleString('ar-EG', { weekday: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' })}` : 'مفيش مواعيد فاضية دلوقتي'}</T> : null}
      {item.bookingMode === 'CONTACT_ONLY'
        ? (item.branch.phone ? <Btn label="اتصال" kind="ghost" onPress={() => void Linking.openURL(`tel:${item.branch.phone}`)} /> : <T muted>تواصل مباشر مع مقدم الخدمة</T>)
        : <Btn label={item.bookingMode === 'DIRECT' ? 'احجز موعد' : 'اطلب حجز'} onPress={() => onBook(item)} />}
      {item.branch.id ? <Btn label="بيانات العيادة" kind="ghost" onPress={() => onClinic(item.branch.id)} /> : null}
    </Card>} />;
}
