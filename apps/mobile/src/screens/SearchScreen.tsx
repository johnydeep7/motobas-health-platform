import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dimensions, FlatList, Linking, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  allListings,
  COLD_START_TIMEOUT_MS,
  getListings,
  isTimeout,
  listVillages,
  Listing,
  searchServices,
  Service,
  Village,
  warmup,
} from '../api';
import { Btn, Card, Chip, ChipRow, EmptyState, Featured, Field, Notice, T, Waking, colors, space, type } from '../ui';
import { KIND_AR } from '../place';
import { bookingState } from '../facility';
import { suggestSpecialty } from '../specialty';

type Phase = 'idle' | 'loading' | 'waking' | 'error';

/** Same Arabic normalisation the directory uses, so a bare first letter still matches. */
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();

/** `initialQuery` is what the first screen hands over when a tile or its search box is used, so this screen opens on
 * those results instead of on an empty box. */
export default function SearchScreen({
  onBook,
  onClinic,
  onDirectory,
  onPlace,
  initialQuery,
}: {
  onBook: (s: Service) => void;
  onClinic: (branchId: string) => void;
  onDirectory: () => void;
  onPlace: (id: string) => void;
  initialQuery?: string;
}) {
  const [q, setQ] = useState(initialQuery ?? '');
  const [complaint, setComplaint] = useState('');
  const [suggestion, setSuggestion] = useState<{ label: string; matched: string } | null>(null);
  const [items, setItems] = useState<Service[]>([]);
  const [villages, setVillages] = useState<Village[]>([]);
  const [places, setPlaces] = useState<Listing[]>([]);
  const [villageId, setVillageId] = useState('');
  const [phase, setPhase] = useState<Phase>('loading');
  const [msg, setMsg] = useState('');
  const runSeq = useRef(0); // ignore answers to older keystrokes
  const firstLoad = useRef(true); // the very first search may wait for a sleeping server

  const run = useCallback(async (text: string, vid = '') => {
    const cold = firstLoad.current;
    const seq = ++runSeq.current;
    setPhase('loading');
    setMsg('');
    // On a cold start the request can take a minute; say so after a few seconds instead of showing a silent spinner.
    const slowTimer = setTimeout(() => setPhase((p) => (p === 'loading' ? 'waking' : p)), 3000);
    const r = await searchServices(text.trim(), vid || undefined, cold ? COLD_START_TIMEOUT_MS : undefined);
    clearTimeout(slowTimer);
    if (seq !== runSeq.current) return;
    firstLoad.current = false;
    if (r.ok) {
      setItems(r.data.items);
      setPhase('idle');
      return;
    }
    setPhase('error');
    setMsg(
      isTimeout(r)
        ? 'الموقع مش بيرد دلوقتي. أول فتح بعد فترة سكون ممكن ياخد دقيقة. جرّب تاني.'
        : r.status === 0
          ? 'مفيش اتصال بالإنترنت.'
          : 'مقدرناش نحمّل النتائج.',
    );
  }, []);

  useEffect(() => {
    void listVillages().then((r) => {
      if (r.ok) setVillages(r.data.items);
    });
  }, []);
  // The directory places load once, so a suggestion can appear from the very first letter typed here.
  useEffect(() => {
    void getListings(COLD_START_TIMEOUT_MS).then((r) => {
      if (r.ok) setPlaces(allListings(r.data));
    });
  }, []);
  // Wake the server while the first screen is being read, so the first search usually finds it awake.
  useEffect(() => {
    void warmup();
  }, []);
  // Search as you type (debounced) so there is no extra tap; light on slow networks.
  useEffect(() => {
    const t = setTimeout(() => void run(q, villageId), 120);
    return () => clearTimeout(t);
  }, [q, villageId, run]);

  // Place suggestions are filtered on the phone: the directory is small and already loaded, so no extra request per keystroke.
  const placeMatches = useMemo(() => {
    const text = norm(q);
    if (!text) return [] as Listing[];
    return places
      .filter((l) =>
        norm(`${l.nameAr} ${l.specialtyAr} ${l.villageNameAr} ${l.addressText ?? ''} ${l.phone ?? ''} ${KIND_AR[l.kind] ?? ''}`).includes(
          text,
        ),
      )
      .slice(0, 5);
  }, [places, q]);

  const insets = useSafeAreaInsets();
  // On a very short screen (the old 320x480 class) there is not enough room for the full card above the tab bar, so the
  // card tightens and its secondary action becomes a link. Normal screens keep the card exactly as it is.
  const [short] = useState(() => Dimensions.get('window').height < 560);
  const busy = phase === 'loading' || phase === 'waking';
  const noResults = phase === 'idle' && !items.length && !placeMatches.length;
  // The site puts a results head over the list: a 26 title and a line saying what is under it. The numbers are the
  // real counts of what this screen is holding, not a claim about the directory.
  const n = (v: number) => v.toLocaleString('ar-EG');
  // «مكان» for 11 and above, «أماكن» for 3 to 10, the same rule the first screen's tiles follow.
  const placeCount = (v: number) => `${n(v)} ${v >= 3 && v <= 10 ? 'أماكن' : 'مكان'}`;
  const countLine =
    phase === 'idle'
      ? [
          items.length ? `${n(items.length)} خدمة متاحة للحجز` : null,
          placeMatches.length ? `${placeCount(placeMatches.length)} من الدليل` : null,
        ]
          .filter(Boolean)
          .join(' · ')
      : '';
  // The last card keeps the safe-area inset below it, so its buttons are never jammed against the tab bar or the
  // system gesture area. (The tab bar is a sibling of this list, not an overlay, so its own height is not added here:
  // doing that would leave an empty band under every list.)
  return (
    <FlatList
      data={items}
      keyExtractor={(i) => i.id}
      contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 16 + insets.bottom }}
      refreshing={busy}
      onRefresh={() => void run(q, villageId)}
      ListHeaderComponent={
        <View style={{ gap: space.md }}>
          {/* The speciality tiles live on the first screen (screens/HomeScreen.tsx): a tile there opens this screen with its
          speciality already in the box. What stays here is the results head, the search itself, and the way through for
          someone who cannot name a speciality, which sits at the bottom of the list. */}
          <T bold size={type.display}>
            نتايج البحث
          </T>
          {countLine ? (
            <T muted size={type.small} style={{ marginTop: -4 }}>
              {countLine}
            </T>
          ) : null}
          <Field
            testID="home-search-input"
            hideLabel={short}
            label="أو ابحث باسم الدكتور أو المكان"
            value={q}
            onChangeText={setQ}
            placeholder="مثال: باطنة"
            returnKeyType="search"
            onSubmitEditing={() => void run(q, villageId)}
          />
          {villages.length > 0 ? (
            <ChipRow>
              <Chip label="كل مطوبس وضواحيها" active={!villageId} onPress={() => setVillageId('')} />
              {villages.map((v) => (
                <Chip
                  key={v.id}
                  label={v.nameAr}
                  active={villageId === v.id}
                  onPress={() => setVillageId(villageId === v.id ? '' : v.id)}
                />
              ))}
            </ChipRow>
          ) : null}
          <ChipRow>
            {['باطنة', 'أطفال', 'نساء وتوليد', 'أسنان', 'تحاليل', 'أشعة'].map((k) => (
              <Chip key={k} label={k} active={q === k} onPress={() => setQ(q === k ? '' : k)} />
            ))}
          </ChipRow>
          {phase === 'loading' && !items.length ? <T muted>جاري التحميل...</T> : null}
          {phase === 'waking' ? <Waking /> : null}
          {phase === 'error' ? (
            <>
              <Notice text={msg} />
              <Btn label="إعادة المحاولة" onPress={() => void run(q, villageId)} />
            </>
          ) : null}
          {noResults ? (
            <EmptyState
              title={q.trim() ? 'مفيش نتائج مطابقة' : 'مفيش خدمات متاحة للحجز دلوقتي'}
              body={q.trim() ? 'جرّب اسم أو تخصص أو قرية تانية.' : 'دليل الأماكن تحت فيه عيادات ومعامل تتصل بيها.'}
            />
          ) : null}
          {placeMatches.length > 0 ? (
            <View style={{ gap: 8 }}>
              <T bold size={type.h3}>
                أماكن من الدليل
              </T>
              {placeMatches.map((l, i) => (
                <Pressable
                  key={l.id}
                  testID={i === 0 ? 'directory-place-first' : undefined}
                  accessibilityRole="button"
                  accessibilityLabel={l.nameAr}
                  onPress={() => onPlace(l.id)}
                >
                  <Card>
                    <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>
                      <T
                        size={type.micro}
                        style={{
                          backgroundColor: colors.brandSoft,
                          color: colors.brand,
                          paddingHorizontal: 12,
                          paddingVertical: space.xs,
                          borderRadius: 999,
                          overflow: 'hidden',
                        }}
                      >
                        {KIND_AR[l.kind] ?? l.kind}
                      </T>
                      {l.featured ? <Featured /> : null}
                      {l.verification !== 'VERIFIED' ? (
                        <T
                          size={type.micro}
                          bold
                          style={{
                            backgroundColor: colors.warnSoft,
                            color: colors.warn,
                            paddingHorizontal: 12,
                            paddingVertical: space.xs,
                            borderRadius: 999,
                            overflow: 'hidden',
                          }}
                        >
                          لسه بيتأكد
                        </T>
                      ) : null}
                    </View>
                    <T bold size={type.h3}>
                      {l.nameAr}
                    </T>
                    <T muted size={14}>
                      {l.specialtyAr} · {l.villageNameAr}
                      {l.addressText ? ` · ${l.addressText}` : ''}
                    </T>
                    <T size={14} style={{ color: colors.brand }}>
                      كل التفاصيل
                    </T>
                  </Card>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      }
      ListFooterComponent={
        <View style={{ marginTop: 4, gap: 12 }}>
          {/* The way through for someone who cannot name a speciality: the same words and the same suggestion it always had,
          moved under the results so the search box stays the first thing on the screen. */}
          <Card testID="home-complaint-card">
            <T bold size={type.h3}>
              مش عارف تختار؟
            </T>
            <T muted size={14}>
              اكتب اللي حاسس بيه بكلامك، وإحنا نقترح التخصص.
            </T>
            <Field
              label="اكتب شكوتك"
              value={complaint}
              onChangeText={(v) => {
                setComplaint(v);
                setSuggestion(null);
              }}
              placeholder="مثال: سناني بتوجعني"
              returnKeyType="search"
              onSubmitEditing={() => {
                const g = suggestSpecialty(complaint);
                setSuggestion(g);
                if (g) setQ(g.label);
              }}
            />
            <Btn
              label="اقترح لي تخصص"
              onPress={() => {
                const g = suggestSpecialty(complaint);
                setSuggestion(g);
                if (g) setQ(g.label);
              }}
              disabled={complaint.trim().length < 2}
            />
            {suggestion ? <Notice text={`قصدك ${suggestion.label}؟ لو مش هو، اختار تخصص تاني من فوق.`} /> : null}
          </Card>
          <Card testID="home-directory-card">
            <T bold size={type.h3}>
              دليل الأماكن الطبية
            </T>
            <T muted>أطباء وعيادات وصيدليات ومعامل في مطوبس وقراها. للاطلاع والاتصال، وأي مكان متاح للحجز بيظهر مواعيده في صفحته.</T>
            <Btn testID="home-directory-open" label="دليل الأماكن الطبية" onPress={onDirectory} />
          </Card>
        </View>
      }
      renderItem={({ item }) => {
        // The same rule the API applies: a published slot, a request, or a phone call.
        const state = bookingState(item);
        return (
          <Card tight={short}>
            <T bold size={short ? 15 : 17}>
              {item.medicalService.nameAr}
            </T>
            <T muted lines={short ? 2 : undefined}>
              {item.branch.organization.name} · {item.branch.name}
            </T>
            <T muted>
              {item.branch.village.nameAr}
              {item.doctor ? ` · د. ${item.doctor.fullName}` : ''}
            </T>
            {state === 'BOOKABLE' && item.nextSlotAt ? (
              <T
                muted
              >{`أقرب ميعاد: ${new Date(item.nextSlotAt).toLocaleString('ar-EG', { weekday: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' })}`}</T>
            ) : null}
            {state === 'NO_SLOTS' ? <T muted>مفيش مواعيد للحجز دلوقتي. كلم المكان تحجز.</T> : null}
            {state === 'BOOKABLE' || state === 'REQUEST' ? (
              <Btn testID="service-book-button" label={state === 'BOOKABLE' ? 'احجز ميعاد' : 'اطلب حجز'} onPress={() => onBook(item)} />
            ) : item.branch.phone ? (
              <Btn label="اتصال" kind="ghost" onPress={() => void Linking.openURL(`tel:${item.branch.phone}`)} />
            ) : (
              <T muted>تواصل مباشر مع مقدم الخدمة</T>
            )}
            {item.branch.id ? (
              short ? (
                <Pressable
                  testID="service-branch-details"
                  accessibilityRole="link"
                  accessibilityLabel="بيانات المكان"
                  hitSlop={10}
                  onPress={() => onClinic(item.branch.id)}
                >
                  <T muted size={14} style={{ textDecorationLine: 'underline' }}>
                    بيانات المكان
                  </T>
                </Pressable>
              ) : (
                <Btn testID="service-branch-details" label="بيانات المكان" kind="ghost" onPress={() => onClinic(item.branch.id)} />
              )
            ) : null}
          </Card>
        );
      }}
    />
  );
}
