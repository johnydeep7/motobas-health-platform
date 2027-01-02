import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { allListings, COLD_START_TIMEOUT_MS, getListings, isTimeout, Listing, Listings, trackEvent } from '../api';
import { Btn, Card, Chip, EmptyState, Featured, Field, Loading, Notice, SectionTitle, T, Waking, colors, space, type } from '../ui';
import { KIND_AR } from '../place';

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();

/** Local Egyptian numbers (01xxxxxxxxx) become +201xxxxxxxxx for the dialer; the number shown is the stored one. */
const telHref = (phone: string) => {
  const d = phone.replace(/[^\d+]/g, '');
  return 'tel:' + (d.startsWith('0') ? '+20' + d.slice(1) : d);
};
/** Mobile lines (010/011/012/015) can be reached on WhatsApp; landlines cannot. */
const isMobile = (phone: string) => /^01[0125]\d{8}$/.test(phone.replace(/\D/g, ''));
const waHref = (phone: string) => 'https://wa.me/20' + phone.replace(/\D/g, '').slice(1);
const mapsHref = (name: string, village: string) =>
  'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(`${name} ${village} مطوبس`);

/** Browse-only list of medical places, same wording as the web directory. Each card opens the place's own page. */
export default function DirectoryScreen({ onBack, onOpen }: { onBack: () => void; onOpen: (id: string) => void }) {
  const [data, setData] = useState<Listings | null>(null);
  const [state, setState] = useState<'loading' | 'waking' | 'ok' | 'error'>('loading');
  const [msg, setMsg] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [kind, setKind] = useState('');
  const [village, setVillage] = useState('');
  const [q, setQ] = useState('');

  const load = useCallback(async () => {
    setState('loading');
    // The first call after the free host has been idle can take a minute: say so instead of a bare spinner.
    const slow = setTimeout(() => setState((s) => (s === 'loading' ? 'waking' : s)), 3000);
    const r = await getListings(COLD_START_TIMEOUT_MS);
    clearTimeout(slow);
    if (r.ok) {
      setData(r.data);
      setState('ok');
      return;
    }
    setMsg(
      isTimeout(r)
        ? 'الموقع مش بيرد دلوقتي. أول فتح بعد فترة سكون ممكن ياخد دقيقة. جرّب تاني.'
        : r.status === 0
          ? 'مفيش اتصال بالإنترنت.'
          : 'مقدرناش نحمّل الدليل.',
    );
    setState('error');
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const all = useMemo(() => allListings(data), [data]);
  const specialties = useMemo(() => [...new Set(all.map((l) => l.specialtyAr))].sort((a, b) => a.localeCompare(b, 'ar')), [all]);
  const villages = useMemo(() => [...new Set(all.map((l) => l.villageNameAr))].sort((a, b) => a.localeCompare(b, 'ar')), [all]);
  const kinds = useMemo(() => [...new Set(all.map((l) => l.kind))], [all]);
  const shown = all.filter(
    (l) =>
      (!specialty || l.specialtyAr === specialty) &&
      (!kind || l.kind === kind) &&
      (!village || l.villageNameAr === village) &&
      (!q.trim() ||
        norm(`${l.nameAr} ${l.specialtyAr} ${l.villageNameAr} ${l.addressText ?? ''} ${l.phone ?? ''} ${KIND_AR[l.kind] ?? ''}`).includes(
          norm(q),
        )),
  );
  const firstGroup = shown.length ? shown[0].specialtyAr : '';
  const groups = new Map<string, Listing[]>();
  for (const l of shown) {
    const list = groups.get(l.specialtyAr) ?? [];
    list.push(l);
    groups.set(l.specialtyAr, list);
  }
  const filtered = !!(specialty || kind || village || q.trim());
  const verified = data?.verified ?? 0;
  const unverified = data?.unverified ?? 0;
  // Arabic-Indic digits and the same «مكان / أماكن» rule the first screen uses, so a count reads the same everywhere.
  const n = (v: number) => v.toLocaleString('ar-EG');
  const placeWord = (v: number) => (v >= 3 && v <= 10 ? 'أماكن' : 'مكان');
  // The total is the API's own count, not the sum of the sections: a place the API has not filed under a speciality yet
  // still counts as a place in Mutubas, so summing the groups would print a total smaller than the directory holds.
  const total = data?.count ?? all.length;
  const countLine = !all.length
    ? 'مفيش أماكن منشورة لحد الآن'
    : filtered
      ? `${n(shown.length)} ${placeWord(shown.length)} بالفلتر ده من ${n(total)} مكان`
      : `${n(total)} مكان في مطوبس وقراها${unverified ? (verified ? ` · منهم ${n(verified)} اتأكدوا و${n(unverified)} لسه بيتأكدوا` : ` · منهم ${n(unverified)} لسه بيتأكدوا`) : ''}`;

  const open = (url: string) => void Linking.openURL(url);
  /** One scrollable line of filter chips, starting at the right edge (first chip rightmost), so the places stay near the top of the screen. */
  const Chips = ({
    items,
    active,
    onPick,
    allLabel,
  }: {
    items: Array<[string, string]>;
    active: string;
    onPick: (v: string) => void;
    allLabel: string;
  }) => {
    const ref = useRef<{ scrollToEnd: (o?: { animated?: boolean }) => void } | null>(null);
    const list: Array<[string, string]> = [['', allLabel], ...items];
    // nestedScrollEnabled: a vertical drag that starts on this row must scroll the page, not be eaten by the row.
    return (
      <ScrollView
        ref={ref as never}
        horizontal
        nestedScrollEnabled
        showsHorizontalScrollIndicator={false}
        onContentSizeChange={() => ref.current?.scrollToEnd({ animated: false })}
        contentContainerStyle={{ gap: 8, flexDirection: 'row' }}
        style={{ flexGrow: 0 }}
      >
        {[...list].reverse().map(([v, label]) => (
          <Chip key={v || '_all'} label={label} active={active === v} onPress={() => onPick(active === v ? '' : v)} />
        ))}
      </ScrollView>
    );
  };
  const Row = ({ children }: { children: React.ReactNode }) => (
    <View style={{ flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 8 }}>{children}</View>
  );

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
      {/* The site's back affordance is a small link, not a full-width button: the button took a whole band of the first
        screen and pushed the directory's own title down. */}
      <Pressable
        accessibilityRole="link"
        accessibilityLabel="رجوع"
        onPress={onBack}
        hitSlop={8}
        style={{ alignSelf: 'flex-end', flexDirection: 'row-reverse', alignItems: 'center', gap: 4, minHeight: 32 }}
      >
        <T size={type.h3} style={{ color: colors.brand }}>
          ‹
        </T>
        <T size={type.small} style={{ color: colors.brand }}>
          رجوع
        </T>
      </Pressable>
      <T muted size={type.micro}>
        دليل الخدمات الصحية المحلي
      </T>
      <T bold size={type.display} style={{ marginTop: -6 }}>
        دليل الأماكن الطبية
      </T>
      {state === 'loading' ? <Loading /> : null}
      {state === 'waking' ? <Waking /> : null}
      {state === 'error' ? (
        <>
          <Notice text={msg} />
          <Btn label="إعادة المحاولة" onPress={() => void load()} />
        </>
      ) : null}
      {state === 'ok' ? (
        <>
          <T muted size={type.small} tnum style={{ marginTop: -4 }}>
            {countLine}
          </T>
          <Field label="ابحث في الدليل" value={q} onChangeText={setQ} placeholder="اسم المكان أو الدكتور أو التخصص أو القرية" />
          {specialties.length > 0 ? (
            <Chips allLabel="كل التخصصات" items={specialties.map((x) => [x, x])} active={specialty} onPick={setSpecialty} />
          ) : null}
          {kinds.length > 1 ? (
            <Chips allLabel="كل الأنواع" items={kinds.map((k) => [k, KIND_AR[k] ?? k])} active={kind} onPick={setKind} />
          ) : null}
          {villages.length > 1 ? (
            <Chips allLabel="كل الأماكن" items={villages.map((x) => [x, x])} active={village} onPick={setVillage} />
          ) : null}
          {groups.size ? (
            [...groups.entries()].map(([sp, items]) => (
              <View key={sp} style={{ gap: space.md }}>
                <View style={{ flexDirection: 'row-reverse', justifyContent: 'space-between', alignItems: 'center', marginTop: space.sm }}>
                  <T bold size={type.h2}>
                    {sp}
                  </T>
                  <T muted size={type.small}>
                    {n(items.length)} {placeWord(items.length)}
                  </T>
                </View>
                {items.map((l, i) => (
                  <Card key={l.id}>
                    <Row>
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
                        {KIND_AR[l.kind] ?? 'مكان'}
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
                    </Row>
                    <T bold size={type.h3}>
                      {l.nameAr}
                    </T>
                    <T muted>
                      {l.villageNameAr}
                      {l.addressText ? ` · ${l.addressText}` : ''}
                    </T>
                    {l.verification !== 'VERIFIED' ? (
                      <T muted size={type.small}>
                        بيانات من مصدر عام، اتصل وأكد قبل ما تروح.
                      </T>
                    ) : null}
                    {/* A phone number is a left-to-right run inside a right-to-left line: without isolating it the digits come out
              reversed («27736901 10 20+»). */}
                    {l.phone ? (
                      <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: space.sm }}>
                        <T muted size={type.small}>
                          تليفون:
                        </T>
                        <T size={type.small} style={{ writingDirection: 'ltr', textAlign: 'left' }}>{`\u2066${l.phone}\u2069`}</T>
                      </View>
                    ) : (
                      <T muted size={type.small}>
                        مفيش تليفون منشور
                      </T>
                    )}
                    <Row>
                      {l.phone ? (
                        <Btn
                          label="اتصال"
                          kind="ghost"
                          onPress={() => {
                            void trackEvent({ type: 'CONTACT_TAP', contactKind: 'CALL', directoryListingId: l.id });
                            open(telHref(l.phone as string));
                          }}
                        />
                      ) : null}
                      {l.phone && isMobile(l.phone) ? (
                        <Btn
                          label="واتساب"
                          kind="ghost"
                          onPress={() => {
                            void trackEvent({ type: 'CONTACT_TAP', contactKind: 'WHATSAPP', directoryListingId: l.id });
                            open(waHref(l.phone as string));
                          }}
                        />
                      ) : null}
                      <Btn label="الخريطة" kind="ghost" onPress={() => open(mapsHref(l.nameAr, l.villageNameAr))} />
                      <Btn
                        testID={sp === firstGroup && i === 0 ? 'directory-list-first' : undefined}
                        label="كل التفاصيل"
                        onPress={() => onOpen(l.id)}
                      />
                    </Row>
                  </Card>
                ))}
              </View>
            ))
          ) : (
            <EmptyState
              title={all.length ? 'مفيش نتائج للفلتر ده' : 'الدليل لسه بيتجهز'}
              body={
                all.length
                  ? 'جرّب تخصص تاني أو تشيل فلتر القرية.'
                  : 'الأماكن بتتجمع وتتراجع واحدة واحدة. الخدمات المتاحة للحجز موجودة في البحث.'
              }
              action={<Btn label="ابحث في الخدمات المتاحة" onPress={onBack} />}
            />
          )}
          <Notice text="الأماكن دي اتجمعت من صفحات ومصادر عامة. الأماكن اللي مكتوب عليها «لسه بيتأكد» بياناتها من المصدر زي ما هي ولسه حدش أكدها بالتليفون، فالأفضل تتصل وتتأكد قبل ما تروح. أي تصحيح بيتراجع من الإدارة قبل النشر." />
          <T muted size={13}>
            المعلومات دي للاسترشاد فقط ومش بديل عن استشارة طبيب. المواعيد والأسعار بتتأكد من المكان نفسه.
          </T>
        </>
      ) : null}
    </ScrollView>
  );
}
