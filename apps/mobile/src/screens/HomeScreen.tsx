import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLD_START_TIMEOUT_MS, getListings, getService, isTimeout, Listings, searchServices, Service, warmup } from '../api';
import { BRAND_PROMISE, BRAND_SLOGAN, BRAND_SLOGAN_LINES } from '../brand';
import { Btn, Card, Notice, T, TAP, Waking, colors, dayLabel, fmtTime, font, line, nextDays, shape, space, tnum, type } from '../ui';

type Phase = 'loading' | 'waking' | 'ok' | 'error';

/** His sentence, word for word, in the space the greeting and the question used to take. */
const WELCOME = 'كن حامدا فقد سمع الله لمن حمده';
/** Arabic-Indic digits, the same numerals the site and the rest of the app use. */
const ar = (n: number) => n.toLocaleString('ar-EG');
/** «مكان» for 11 and above, «أماكن» for 3 to 10, «مكان» for one and two: the count reads as Arabic, not as a label. */
const placeWord = (n: number) => (n >= 3 && n <= 10 ? 'أماكن' : 'مكان');
/** The Cairo calendar day of an ISO time, so «النهاردة» follows the place's own day rather than the phone's clock. */
const cairoDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });

/**
 * The first screen: who we are, what the person needs today, the specialities as a way into the directory, and the one
 * appointment the API can actually offer.
 *
 * Nothing here is invented: every name, time, price and count comes from the API at the moment the screen opens, and
 * when there is no open time the card says so in words instead of showing an empty box.
 */
export default function HomeScreen({
  onSearch,
  onOpenDirectory,
  onBook,
}: {
  onSearch: (q: string) => void;
  onOpenDirectory: () => void;
  onBook: (s: Service) => void;
}) {
  const insets = useSafeAreaInsets();
  const [services, setServices] = useState<Service[]>([]);
  const [listings, setListings] = useState<Listings | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [msg, setMsg] = useState('');
  const [q, setQ] = useState('');
  /** The hero's price and length, when the place publishes them; the list endpoint does not carry either. */
  const [detail, setDetail] = useState<{ price: string | number | null; durationMinutes: number | null } | null>(null);

  const load = useCallback(async () => {
    setPhase('loading');
    setMsg('');
    // The free host sleeps: after a few seconds the screen says it is waking the server instead of looking dead.
    const slow = setTimeout(() => setPhase((p) => (p === 'loading' ? 'waking' : p)), 3000);
    const [s, l] = await Promise.all([searchServices('', undefined, COLD_START_TIMEOUT_MS), getListings(COLD_START_TIMEOUT_MS)]);
    clearTimeout(slow);
    if (l.ok) setListings(l.data);
    if (s.ok) {
      setServices(s.data.items);
      setPhase('ok');
      return;
    }
    setPhase('error');
    setMsg(
      isTimeout(s)
        ? 'الموقع مش بيرد دلوقتي. أول فتح بعد فترة سكون ممكن ياخد دقيقة. جرّب تاني.'
        : s.status === 0
          ? 'مفيش اتصال بالإنترنت.'
          : 'مقدرناش نحمّل المواعيد.',
    );
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  // Wake the server while the person is still reading this screen, so the first search usually finds it awake.
  useEffect(() => {
    void warmup();
  }, []);

  /**
   * The nearest time the API is actually offering: a published slot or a request the place will answer, never one that
   * has already passed. Ties are broken by name so the card is stable between two opens instead of flickering.
   */
  const hero = useMemo(() => {
    const open = services
      .filter((s) => !!s.nextSlotAt && (s.bookingState === 'BOOKABLE' || s.bookingState === 'REQUEST'))
      .filter((s) => new Date(s.nextSlotAt as string).getTime() > Date.now())
      .sort(
        (a, b) =>
          new Date(a.nextSlotAt as string).getTime() - new Date(b.nextSlotAt as string).getTime() ||
          a.branch.organization.name.localeCompare(b.branch.organization.name, 'ar'),
      );
    return open[0] ?? null;
  }, [services]);
  const heroAt = hero?.nextSlotAt ?? null;
  const heroToday = !!heroAt && cairoDay(heroAt) === nextDays(1)[0];

  useEffect(() => {
    setDetail(null);
    if (!hero) return;
    let live = true;
    void getService(hero.id)
      .then((r) => {
        if (live && r.ok) setDetail({ price: r.data.price, durationMinutes: r.data.durationMinutes });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hero?.id]);

  // The specialities as the directory actually holds them, biggest first: the number inside each tile is the count of
  // places in that speciality, so a tile with «٢٣» opens twenty-three real places and not a promise of some.
  //
  // Every speciality the API returns is shown, none of them is cut and none is written into the app: the taxonomy is
  // the API's, so a speciality it adds appears here on its own and one it renames renames here too. A speciality with
  // no places yet keeps its tile and carries no number, rather than advertising a zero.
  const groups = useMemo(
    () =>
      Object.entries(listings?.bySpecialty ?? {})
        .map(([label, list]) => ({ label, count: list.length }))
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ar')),
    [listings],
  );
  const total = listings?.count ?? 0;

  const priceNum = detail?.price != null ? Number(detail.price) : null;
  const price = priceNum !== null && Number.isFinite(priceNum) ? `${ar(priceNum)} ج.م` : null;
  const heroLine = hero
    ? [
        hero.branch.village.nameAr,
        hero.medicalService.nameAr,
        price,
        detail?.durationMinutes ? `${ar(detail.durationMinutes)} دقيقة` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';

  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: space.lg + insets.bottom, gap: space.md }}>
      {/* The slogan is the headline here, in the brand's own weight: it is what the app is, in his words, and the first
        thing a person reads. The promise answers it one step quieter, then his sentence. The header carries the
        wordmark alone, so nothing is said twice. */}
      <View style={{ gap: 4 }}>
        {/* Two balanced lines, not whatever the measure leaves: at 30 the slogan broke after «على» and left «ميعاد» alone. */}
        {BRAND_SLOGAN_LINES.map((l) => (
          <T key={l} style={s.slogan} lines={1}>
            {l}
          </T>
        ))}
        <T size={type.body} style={s.promise}>
          {BRAND_PROMISE}
        </T>
        <T style={s.welcome}>{WELCOME}</T>
      </View>
      {/* The field carries its own mark, so an empty bar reads as «search here» instead of as a blank box. */}
      <View style={s.searchBox}>
        <T size={18} style={s.searchGlyph} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          ⌕
        </T>
        <TextInput
          testID="home-search-input"
          accessibilityLabel="ابحث عن تخصص أو دكتور"
          value={q}
          onChangeText={setQ}
          placeholder="ابحث عن تخصص أو دكتور"
          placeholderTextColor={colors.muted}
          returnKeyType="search"
          onSubmitEditing={() => {
            const text = q.trim();
            if (text) onSearch(text);
          }}
          style={s.search}
        />
      </View>

      {phase === 'waking' ? <Waking /> : null}
      {phase === 'error' ? (
        <>
          <Notice text={msg} />
          <Btn label="إعادة المحاولة" onPress={() => void load()} />
        </>
      ) : null}

      <View style={s.secRow}>
        <T bold size={type.h2}>
          الأقسام
        </T>
        {total ? <T muted size={type.micro}>{`${ar(total)} مكان`}</T> : null}
      </View>
      <View style={s.tiles}>
        {groups.length
          ? groups.map((t, i) => (
              <Pressable
                key={t.label}
                testID={i === 0 ? 'home-tile-first' : undefined}
                accessibilityRole="button"
                accessibilityLabel={t.count ? `${t.label}، ${ar(t.count)} ${placeWord(t.count)}` : `${t.label}، مفيش دلوقتي`}
                onPress={() => onSearch(t.label)}
                style={s.tile}
              >
                <T bold size={type.micro} lines={2} style={s.tileLabel}>
                  {t.label}
                </T>
                {/* A speciality with nothing in it yet keeps its tile and says so in the same small type the count would use:
            never a zero, never a blank square, and the same words the site uses. */}
                {t.count ? (
                  <View>
                    <T style={s.tileNum}>{ar(t.count)}</T>
                    <T size={11} style={s.tileCap}>
                      {placeWord(t.count)}
                    </T>
                  </View>
                ) : (
                  <T size={11} style={s.tileCap}>
                    مفيش دلوقتي
                  </T>
                )}
              </Pressable>
            ))
          : [0, 1, 2, 3, 4, 5].map((i) => <View key={i} style={[s.tile, s.tileGhost]} />)}
      </View>
      <Pressable
        testID="home-all-sections"
        accessibilityRole="button"
        accessibilityLabel="افتح الدليل كامل"
        onPress={onOpenDirectory}
        style={s.linkRow}
      >
        <T bold size={type.small} style={{ color: colors.brandDark }}>
          افتح الدليل كامل
        </T>
        <View style={{ flexDirection: 'row-reverse', alignItems: 'center', gap: space.xs + 2 }}>
          {groups.length ? <T muted size={type.micro}>{`${ar(groups.length)} تخصص`}</T> : null}
          <T size={16} style={{ color: colors.brand }}>
            ‹
          </T>
        </View>
      </Pressable>

      {phase === 'loading' ? (
        <View style={s.hero}>
          <ActivityIndicator color={colors.white} />
          <T size={type.micro} style={{ color: colors.brand100 }}>
            بندوّر على أقرب ميعاد...
          </T>
        </View>
      ) : null}

      {phase === 'ok' && hero && heroAt ? (
        <View style={s.hero} testID="home-hero">
          <View style={s.heroEyebrowRow}>
            <View style={s.heroDot} />
            <T bold size={type.micro} style={s.heroEyebrow}>
              {heroToday ? 'أقرب ميعاد فاضي النهاردة' : `أقرب ميعاد متاح ${dayLabel(cairoDay(heroAt))}`}
            </T>
          </View>
          <T style={s.heroTime}>{fmtTime(heroAt)}</T>
          <T bold size={type.h3} lines={2} style={s.heroTitle}>
            {hero.branch.organization.name}
          </T>
          <T size={type.micro} style={s.heroSub}>
            {heroLine}
          </T>
          <T size={type.micro} style={s.heroSub}>
            {hero.bookingMode === 'REQUEST' ? 'طلب حجز بيأكده الاستقبال' : 'بيتأكد فورًا'}
          </T>
          <View style={{ marginTop: space.xs }}>
            <Btn label={hero.bookingState === 'REQUEST' ? 'اطلب حجز' : 'احجز الميعاد'} onPress={() => onBook(hero)} />
          </View>
        </View>
      ) : null}

      {/* No open time at all is a real answer, and the screen says it in words: the directory is still the way in. */}
      {phase === 'ok' && !hero ? (
        <View style={s.hero} testID="home-hero">
          <View style={s.heroEyebrowRow}>
            <View style={s.heroDot} />
            <T bold size={type.micro} style={s.heroEyebrow}>
              مواعيد النهاردة
            </T>
          </View>
          <T bold size={type.h3} style={s.heroTitle}>
            مفيش مواعيد متاحة للحجز دلوقتي
          </T>
          <T size={type.micro} style={s.heroSub}>
            الأماكن في الدليل بتستقبل اتصال، وأول ما تنزل مواعيد جديدة بتظهر هنا.
          </T>
          <View style={{ marginTop: space.xs }}>
            <Btn label="افتح دليل الأماكن" onPress={onOpenDirectory} />
          </View>
        </View>
      ) : null}

      <Card testID="home-directory-card">
        <T bold size={type.h3}>
          دليل الأماكن الطبية
        </T>
        <T muted>أطباء وعيادات وصيدليات ومعامل في مطوبس وقراها. للاطلاع والاتصال، وأي مكان متاح للحجز بيظهر مواعيده في صفحته.</T>
        <Btn testID="home-directory-open" label="دليل الأماكن الطبية" onPress={onOpenDirectory} />
      </Card>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  // The display step, 30/38 ExtraBold, in the brand's dark green, set as two deliberate lines (BRAND_SLOGAN_LINES).
  slogan: { fontFamily: font.heavy, fontSize: type.display, lineHeight: line[type.display], color: colors.brandDark },
  // One step quieter: brand green at 16 SemiBold, 24 leading, so it reads as the answer to the line above it.
  promise: { fontFamily: font.semi, color: colors.brand, lineHeight: 24 },
  // His sentence, in the room the greeting and the question took: one line, warm, at the weight of a greeting rather
  // than of a heading.
  welcome: { fontFamily: font.semi, fontSize: type.h3, lineHeight: 26, color: colors.brandDark, marginTop: 6 },
  searchBox: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    height: 48,
    borderRadius: shape.rBtn,
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    gap: space.xs,
  },
  searchGlyph: { color: colors.muted },
  search: {
    flex: 1,
    height: '100%',
    fontFamily: font.reg,
    fontSize: type.body,
    color: colors.ink,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  // The one brand-coloured block on the screen: white on brand measures 6.33, and the button inside is the accent with
  // its dark ink (8.38), so the card keeps the contrast the rest of the app is held to.
  hero: {
    backgroundColor: colors.brand,
    borderRadius: shape.rCard,
    padding: space.md,
    gap: space.xs,
    shadowColor: '#0b2a30',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  // The site's hero eyebrow is a pill, not a bare line: a translucent white capsule on the brand card.
  heroEyebrowRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: space.sm,
    alignSelf: 'flex-end',
    borderWidth: 1,
    borderColor: colors.brand100,
    borderRadius: shape.rPill,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  heroDot: { width: 6, height: 6, borderRadius: shape.rPill, backgroundColor: colors.accent },
  heroEyebrow: { color: colors.brand100 },
  heroTime: { color: colors.white, fontFamily: font.heavy, fontSize: type.h1, lineHeight: line[type.h1], ...tnum },
  heroTitle: { color: colors.white, lineHeight: 24 },
  heroSub: { color: colors.brand100, lineHeight: line[type.body] },
  secRow: { flexDirection: 'row-reverse', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 2 },
  tiles: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: space.sm },
  // Three to a row as a share of the width rather than a fixed number, so the row is right on a 320 screen and on a 390
  // one without measuring anything at runtime, and square through aspectRatio so the number inside has room.
  // The count sits directly under its label and the pair is centred in the square, so the tile reads as one block
  // instead of a label at the top and a number stranded at the bottom.
  tile: {
    width: '31%',
    aspectRatio: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: shape.rCard,
    padding: space.sm,
    justifyContent: 'center',
    gap: space.xs,
  },
  tileGhost: { backgroundColor: colors.wash },
  tileLabel: { lineHeight: 16 },
  // The count at the size he picked: big enough that the number is what the tile is about.
  tileNum: { fontFamily: font.heavy, fontSize: type.h1, lineHeight: line[type.h1], color: colors.brand, ...tnum },
  tileCap: { color: colors.muted },
  linkRow: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: shape.rField,
    paddingVertical: space.md,
    paddingHorizontal: space.md,
    minHeight: TAP,
  },
});
