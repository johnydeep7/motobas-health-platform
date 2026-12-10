import { StatusBar } from 'expo-status-bar';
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
import { colors, TAB_BAR_HEIGHT } from './src/ui';

type Tab = 'search' | 'mine' | 'staff' | 'admin';
// The admin tab is hidden from patients unless the build sets EXPO_PUBLIC_SHOW_ADMIN=true (use it for an internal admin build).
const ALL_TABS: Array<[Tab, string]> = [['search', 'بحث'], ['mine', 'حجوزاتي'], ['staff', 'الفريق'], ['admin', 'الإدارة']];
const TABS = ALL_TABS.filter(([k]) => k !== 'admin' || process.env.EXPO_PUBLIC_SHOW_ADMIN === 'true');

export default function App() {
  return <SafeAreaProvider>
    <Root />
  </SafeAreaProvider>;
}

/**
 * SafeAreaView from react-native only pads on iOS, so on Android the title sat under the status bar and the tab bar
 * under the navigation buttons. The insets here are the real system insets on both platforms.
 */
function Root() {
  const insets = useSafeAreaInsets();
  // A release build with no API address is not a working app, so it says that instead of showing an empty directory
  // and looking like a broken product. scripts/check-api-url.mjs stops such a build before it is ever made.
  if (API_MISCONFIGURED) return <ConfigError />;
  useState(() => { void trackEvent({ type: 'PAGE_VIEW' }); });
  const [tab, setTab] = useState<Tab>('search');
  const [booking, setBooking] = useState<Service | null>(null);
  const [presetSlot, setPresetSlot] = useState<{ id: string; startsAt: string } | undefined>(undefined);
  const [clinicId, setClinicId] = useState<string | null>(null);
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [directory, setDirectory] = useState(false);
  /** Booking from anywhere: the search list, a clinic page, or a slot already tapped on a place page. */
  const openBooking = (s: Service, slot?: { id: string; startsAt: string }) => { setPresetSlot(slot); setBooking(s); };
  return <View style={styles.root}>
    <StatusBar style="dark" />
    <View style={[styles.header, { paddingTop: insets.top + 12 }]}><Text style={styles.brand}>دليل مطوبس الطبي</Text></View>
    {/* What the owner published for the app, if anything: one small read after the first screen has drawn. */}
    <Announcements />
    <View style={{ flex: 1 }}>
      {tab === 'search' && (booking
        ? <BookScreen service={booking} presetSlot={presetSlot} onBack={() => setBooking(null)} onDone={() => { setBooking(null); setTab('mine'); }} />
        : clinicId
          ? <ClinicScreen branchId={clinicId} onBack={() => setClinicId(null)} onBook={(s) => openBooking(s)} />
          : placeId
            ? <PlaceScreen listingId={placeId} onBack={() => setPlaceId(null)} onBook={openBooking} onOpenClinic={(b) => setClinicId(b)} />
            : directory
              ? <DirectoryScreen onBack={() => setDirectory(false)} onOpen={setPlaceId} />
              : <SearchScreen onBook={(s) => openBooking(s)} onClinic={setClinicId} onDirectory={() => setDirectory(true)} onPlace={setPlaceId} />)}
      {tab === 'mine' && <MyBookingsScreen key="mine" />}
      {tab === 'staff' && <StaffScreen />}
      {tab === 'admin' && <AdminScreen />}
    </View>
    <View style={[styles.tabs, { paddingBottom: insets.bottom }]}>{TABS.map(([k, label]) => <Pressable key={k} testID={`tab-${k}`} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: tab === k }} style={styles.tab} onPress={() => { setTab(k); setBooking(null); setClinicId(null); setPlaceId(null); setDirectory(false); }}>
      <View style={[styles.tabPill, tab === k && styles.tabPillOn]}><Text style={[styles.tabText, tab === k && { color: colors.brand, fontWeight: '700' }]}>{label}</Text></View></Pressable>)}</View>
  </View>;
}

function ConfigError() {
  const insets = useSafeAreaInsets();
  return <View style={[styles.root, { padding: 24, paddingTop: insets.top + 24, gap: 12, justifyContent: 'center' }]}>
    <Text style={{ fontSize: 22, fontWeight: '700', color: colors.ink, textAlign: 'right', writingDirection: 'rtl' }}>النسخة دي مش مضبوطة</Text>
    <Text style={{ fontSize: 17, color: colors.muted, textAlign: 'right', writingDirection: 'rtl' }}>عنوان السيرفر مش موجود في إعدادات البناء، فالتطبيق مش هيعرف يجيب البيانات. النسخة دي محتاجة بناء جديد من الإعدادات الصح.</Text>
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.wash },
  header: { paddingVertical: 12, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: colors.line, backgroundColor: colors.white },
  brand: { fontSize: 20, fontWeight: '700', color: colors.ink, textAlign: 'right', writingDirection: 'rtl' },
  tabs: { flexDirection: 'row-reverse', borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.white },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 14, minHeight: TAB_BAR_HEIGHT },
  tabText: { color: colors.muted, fontSize: 16 },
  tabPill: { paddingHorizontal: 16, paddingVertical: 6, borderRadius: 999 },
  tabPillOn: { backgroundColor: colors.soft },
});
