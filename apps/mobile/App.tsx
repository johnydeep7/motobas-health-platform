import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { API_MISCONFIGURED, type Service } from './src/api';
import { trackEvent } from './src/api';
import Announcements from './src/announcements';
import BookScreen from './src/screens/BookScreen';
import MyBookingsScreen from './src/screens/MyBookingsScreen';
import SearchScreen from './src/screens/SearchScreen';
import DirectoryScreen from './src/screens/DirectoryScreen';
import PlaceScreen from './src/screens/PlaceScreen';
import ClinicScreen from './src/screens/ClinicScreen';
import AdminScreen from './src/screens/AdminScreen';
import StaffScreen from './src/screens/StaffScreen';
import HomeScreen from './src/screens/HomeScreen';
import { colors, font, TAB_BAR_HEIGHT } from './src/ui';
import { TextsProvider } from './src/texts';
import { BRAND_NAME } from './src/brand';
import CairoRegular from './assets/fonts/Cairo-Regular.ttf';
import CairoBold from './assets/fonts/Cairo-Bold.ttf';
import CairoExtraBold from './assets/fonts/Cairo-ExtraBold.ttf';

type Tab = 'home' | 'search' | 'mine' | 'staff' | 'admin';
// The first tab is the first screen: the greeting, the nearest open time, and the specialities with their real counts.
// The admin tab is hidden from patients unless the build sets EXPO_PUBLIC_SHOW_ADMIN=true (use it for an internal admin build).
const ALL_TABS: Array<[Tab, string]> = [
  ['home', 'مواعيد'],
  ['search', 'بحث'],
  ['mine', 'حجوزاتي'],
  ['staff', 'الفريق'],
  ['admin', 'الإدارة'],
];
const TABS = ALL_TABS.filter(([k]) => k !== 'admin' || process.env.EXPO_PUBLIC_SHOW_ADMIN === 'true');

export default function App() {
  return (
    <SafeAreaProvider>
      <TextsProvider>
        <Root />
      </TextsProvider>
    </SafeAreaProvider>
  );
}

/**
 * SafeAreaView from react-native only pads on iOS, so on Android the title sat under the status bar and the tab bar
 * under the navigation buttons. The insets here are the real system insets on both platforms.
 */
function Root() {
  const insets = useSafeAreaInsets();
  // Cairo, the site's typeface, bundled with the app so the phone reads like the site on a device with no network and
  // no font of its own. A weight is a family here (see src/ui.tsx), and nothing is drawn until the three files are in
  // memory, so the first screen never flashes in the system font and then changes under the reader's eyes.
  const [fontsReady] = useFonts({
    Cairo_400Regular: CairoRegular,
    Cairo_700Bold: CairoBold,
    Cairo_800ExtraBold: CairoExtraBold,
  });
  // A release build with no API address is not a working app, so it says that instead of showing an empty directory
  // and looking like a broken product. scripts/check-api-url.mjs stops such a build before it is ever made.
  useState(() => {
    void trackEvent({ type: 'PAGE_VIEW' });
  });
  const [tab, setTab] = useState<Tab>('home');
  /** The query the first screen hands to the search tab, so a tile or the search box lands on its results. */
  const [query, setQuery] = useState('');
  const [booking, setBooking] = useState<Service | null>(null);
  const [presetSlot, setPresetSlot] = useState<{ id: string; startsAt: string } | undefined>(undefined);
  const [clinicId, setClinicId] = useState<string | null>(null);
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [directory, setDirectory] = useState(false);
  /** Booking from anywhere: the first screen, the search list, a clinic page, or a slot already tapped on a place. */
  const openBooking = (s: Service, slot?: { id: string; startsAt: string }) => {
    setPresetSlot(slot);
    setBooking(s);
  };
  /** Leaving the first screen for the search tab: the tab bar stays the way back, so no screen grows its own back arrow. */
  const openSearch = (q: string) => {
    setQuery(q);
    setTab('search');
  };
  const closeOverlays = () => {
    setBooking(null);
    setClinicId(null);
    setPlaceId(null);
    setDirectory(false);
  };

  if (!fontsReady) return <View style={styles.root} />;
  if (API_MISCONFIGURED) return <ConfigError />;
  return (
    <View style={styles.root}>
      <StatusBar style="dark" />
      {/* One column, phone-width, centred: on a desktop browser the app used to stretch across the whole window and
        every card grew with it. On a phone the cap never binds. */}
      <View style={styles.column}>
        <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
          <View style={styles.brandRow}>
            {/* The mark: a calendar with a plus in it, the same idea as the web wordmark, drawn with views so the app
            needs no image and no extra package. */}
            <View style={styles.mark} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <View style={styles.markGrid}>
                <View style={styles.markPlusH} />
                <View style={styles.markPlusV} />
              </View>
            </View>
            <View style={styles.brandWords}>
              {/* The wordmark alone. The slogan is the headline of the first screen, and printing it here as well would put
              the same line twice on one screen. */}
              <Text testID="brand-name" style={styles.brand}>
                {BRAND_NAME}
              </Text>
            </View>
          </View>
        </View>
        {/* What the owner published for the app, if anything: one small read after the first screen has drawn. */}
        <Announcements />
        <View style={{ flex: 1 }}>
          {booking ? (
            <BookScreen
              service={booking}
              presetSlot={presetSlot}
              onBack={() => setBooking(null)}
              onDone={() => {
                setBooking(null);
                setTab('mine');
              }}
            />
          ) : clinicId ? (
            <ClinicScreen branchId={clinicId} onBack={() => setClinicId(null)} onBook={(s) => openBooking(s)} />
          ) : placeId ? (
            <PlaceScreen listingId={placeId} onBack={() => setPlaceId(null)} onBook={openBooking} onOpenClinic={(b) => setClinicId(b)} />
          ) : directory ? (
            <DirectoryScreen onBack={() => setDirectory(false)} onOpen={setPlaceId} />
          ) : tab === 'home' ? (
            <HomeScreen onSearch={openSearch} onOpenDirectory={() => setDirectory(true)} onBook={(s) => openBooking(s)} />
          ) : tab === 'search' ? (
            <SearchScreen
              key={query || 'search'}
              initialQuery={query}
              onBook={(s) => openBooking(s)}
              onClinic={setClinicId}
              onDirectory={() => setDirectory(true)}
              onPlace={setPlaceId}
            />
          ) : tab === 'mine' ? (
            <MyBookingsScreen key="mine" />
          ) : tab === 'staff' ? (
            <StaffScreen />
          ) : (
            <AdminScreen />
          )}
        </View>
        <View style={[styles.tabs, { paddingBottom: insets.bottom }]}>
          {TABS.map(([k, label]) => (
            <Pressable
              key={k}
              testID={`tab-${k}`}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected: tab === k }}
              style={styles.tab}
              onPress={() => {
                setTab(k);
                closeOverlays();
              }}
            >
              <View style={[styles.tabPill, tab === k && styles.tabPillOn]}>
                <Text style={[styles.tabText, tab === k && { color: colors.brand, fontFamily: font.bold }]}>{label}</Text>
              </View>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}

function ConfigError() {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.root, { padding: 24, paddingTop: insets.top + 24, gap: 12, justifyContent: 'center' }]}>
      <Text style={{ fontFamily: font.bold, fontSize: 21, lineHeight: 28, color: colors.ink, textAlign: 'right', writingDirection: 'rtl' }}>
        النسخة دي مش مضبوطة
      </Text>
      <Text
        style={{ fontFamily: font.reg, fontSize: 17, lineHeight: 26, color: colors.muted, textAlign: 'right', writingDirection: 'rtl' }}
      >
        عنوان السيرفر مش موجود في إعدادات البناء، فالتطبيق مش هيعرف يجيب البيانات. النسخة دي محتاجة بناء جديد من الإعدادات الصح.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.wash },
  column: { flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center', backgroundColor: colors.wash },
  header: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
    backgroundColor: colors.white,
  },
  brandRow: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  mark: { width: 34, height: 34, borderRadius: 8, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center' },
  markGrid: {
    width: 20,
    height: 20,
    borderRadius: 8,
    borderWidth: 1.6,
    borderColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markPlusH: { position: 'absolute', width: 10, height: 2.4, backgroundColor: colors.accent, borderRadius: 999 },
  markPlusV: { position: 'absolute', width: 2.4, height: 10, backgroundColor: colors.accent, borderRadius: 999 },
  brandWords: { gap: 1 },
  brand: { fontFamily: font.heavy, fontSize: 19, lineHeight: 26, color: colors.brandDark, textAlign: 'right', writingDirection: 'rtl' },
  tabs: { flexDirection: 'row-reverse', borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.white },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 8, minHeight: TAB_BAR_HEIGHT },
  tabText: { color: colors.muted, fontSize: 15, fontFamily: font.semi },
  // Four tabs on a 320-wide screen leave 80 points each: the pill keeps 10 points of padding so «حجوزاتي» still fits.
  tabPill: { paddingHorizontal: 10, paddingVertical: 10, borderRadius: 999, minHeight: 44, justifyContent: 'center' },
  tabPillOn: { backgroundColor: colors.brandSoft },
});
