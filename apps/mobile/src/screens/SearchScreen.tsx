import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, View } from 'react-native';
import { COLD_START_TIMEOUT_MS, isTimeout, listVillages, searchServices, Service, Village, warmup } from '../api';
import { Btn, Card, Chip, colors, Field, Notice, T } from '../ui';

type Phase = 'idle' | 'loading' | 'waking' | 'error';

export default function SearchScreen({ onBook, onClinic, onDirectory }: { onBook: (s: Service) => void; onClinic: (branchId: string) => void; onDirectory: () => void }) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<Service[]>([]);
  const [villages, setVillages] = useState<Village[]>([]);
  const [villageId, setVillageId] = useState('');
  const [phase, setPhase] = useState<Phase>('loading');
  const [msg, setMsg] = useState('');
  const runSeq = useRef(0); // ignore answers to older keystrokes
  const firstLoad = useRef(true); // the very first search may wait for a sleeping server

  const run = useCallback(async (text: string, vid = '') => {
    const cold = firstLoad.current; const seq = ++runSeq.current;
    setPhase('loading'); setMsg('');
    // On a cold start the request can take a minute; say so after a few seconds instead of showing a silent spinner.
    const slowTimer = setTimeout(() => setPhase((p) => (p === 'loading' ? 'waking' : p)), 3000);
    const r = await searchServices(text.trim(), vid || undefined, cold ? COLD_START_TIMEOUT_MS : undefined);
    clearTimeout(slowTimer);
    if (seq !== runSeq.current) return;
    firstLoad.current = false;
    if (r.ok) {
      setItems(r.data.items); setPhase('idle');
      if (!r.data.items.length) setMsg(text.trim() ? 'مفيش نتائج. جرّب كلمة تانية.' : 'مفيش خدمات متاحة للناس دلوقتي.');
      return;
    }
    setPhase('error');
    setMsg(isTimeout(r) ? 'السيرفر مش بيرد. أول تشغيل بعد فترة سكون ممكن ياخد دقيقة. جرّب تاني.' : r.status === 0 ? 'مفيش اتصال بالإنترنت.' : 'تعذر تحميل النتائج.');
  }, []);

  useEffect(() => { void listVillages().then((r) => { if (r.ok) setVillages(r.data.items); }); }, []);
  // Wake the server while the first screen is being read, so the first search usually finds it awake.
  useEffect(() => { void warmup(); }, []);
  // Search as you type (debounced) so there is no extra tap; light on slow networks.
  useEffect(() => { const t = setTimeout(() => void run(q, villageId), 120); return () => clearTimeout(t); }, [q, villageId, run]);

  const busy = phase === 'loading' || phase === 'waking';
  return <FlatList data={items} keyExtractor={(i) => i.id} contentContainerStyle={{ padding: 16, gap: 12 }} refreshing={busy} onRefresh={() => void run(q, villageId)}
    ListHeaderComponent={<View style={{ gap: 10 }}>
      <Field label="ابحث عن طبيب أو خدمة أو معمل" value={q} onChangeText={setQ} placeholder="مثال: باطنة" returnKeyType="search" onSubmitEditing={() => void run(q, villageId)} />
      {villages.length > 0 ? <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}><Chip label="كل مطوبس وضواحيها" active={!villageId} onPress={() => setVillageId('')} />{villages.map((v) => <Chip key={v.id} label={v.nameAr} active={villageId === v.id} onPress={() => setVillageId(villageId === v.id ? '' : v.id)} />)}</View> : null}
      <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>{['باطنة', 'أطفال', 'نساء وتوليد', 'أسنان', 'تحاليل', 'أشعة'].map((k) => <Chip key={k} label={k} active={q === k} onPress={() => setQ(q === k ? '' : k)} />)}</View>
      {phase === 'loading' && !items.length ? <T muted>جاري التحميل...</T> : null}
      {phase === 'waking' ? <Card>
        <T bold>بنجهّز السيرفر...</T>
        <T muted size={14}>أول فتح بعد فترة سكون بياخد لحد دقيقة على الاستضافة المجانية. استنى شوية، مفيش داعي تقفل التطبيق.</T>
        <ActivityIndicator color={colors.brand} />
      </Card> : null}
      {phase === 'error' ? <><Notice text={msg} /><Btn label="إعادة المحاولة" onPress={() => void run(q, villageId)} /></> : (msg ? <Notice text={msg} /> : null)}
    </View>}
    ListFooterComponent={<View style={{ marginTop: 4 }}><Card>
      <T bold size={17}>دليل الأماكن الطبية</T>
      <T muted>أطباء وعيادات وصيدليات ومعامل في مطوبس وقراها. للاطلاع والاتصال بس، مش للحجز.</T>
      <Btn label="دليل الأماكن الطبية" onPress={onDirectory} />
    </Card></View>}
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
