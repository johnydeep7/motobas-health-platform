import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import type { Service } from './src/api';
import { trackEvent } from './src/api';
import BookScreen from './src/screens/BookScreen';
import MyBookingsScreen from './src/screens/MyBookingsScreen';
import SearchScreen from './src/screens/SearchScreen';
import ClinicScreen from './src/screens/ClinicScreen';
import AdminScreen from './src/screens/AdminScreen';
import StaffScreen from './src/screens/StaffScreen';
import { colors } from './src/ui';

type Tab = 'search' | 'mine' | 'staff' | 'admin';
// The admin tab is hidden from patients unless the build sets EXPO_PUBLIC_SHOW_ADMIN=true (use it for an internal admin build).
const ALL_TABS: Array<[Tab, string]> = [['search', 'بحث'], ['mine', 'حجوزاتي'], ['staff', 'الفريق'], ['admin', 'الإدارة']];
const TABS = ALL_TABS.filter(([k]) => k !== 'admin' || process.env.EXPO_PUBLIC_SHOW_ADMIN === 'true');

export default function App() {
  useState(() => { void trackEvent({ type: 'PAGE_VIEW' }); });
  const [tab, setTab] = useState<Tab>('search');
  const [booking, setBooking] = useState<Service | null>(null);
  const [clinicId, setClinicId] = useState<string | null>(null);
  return <SafeAreaView style={styles.root}>
    <StatusBar style="dark" />
    <View style={styles.header}><Text style={styles.brand}>دليل مطوبس الطبي</Text></View>
    <View style={{ flex: 1 }}>
      {tab === 'search' && (booking
        ? <BookScreen service={booking} onBack={() => setBooking(null)} onDone={() => { setBooking(null); setTab('mine'); }} />
        : clinicId
          ? <ClinicScreen branchId={clinicId} onBack={() => setClinicId(null)} onBook={setBooking} />
          : <SearchScreen onBook={setBooking} onClinic={setClinicId} />)}
      {tab === 'mine' && <MyBookingsScreen key="mine" />}
      {tab === 'staff' && <StaffScreen />}
      {tab === 'admin' && <AdminScreen />}
    </View>
    <View style={styles.tabs}>{TABS.map(([k, label]) => <Pressable key={k} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: tab === k }} style={styles.tab} onPress={() => { setTab(k); setBooking(null); setClinicId(null); }}>
      <Text style={[styles.tabText, tab === k && { color: colors.brand, fontWeight: '700' }]}>{label}</Text></Pressable>)}</View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.wash },
  header: { paddingVertical: 14, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: colors.line, backgroundColor: colors.white },
  brand: { fontSize: 20, fontWeight: '700', color: colors.ink, textAlign: 'right', writingDirection: 'rtl' },
  tabs: { flexDirection: 'row-reverse', borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.white },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 16, minHeight: 56 },
  tabText: { color: colors.muted, fontSize: 16 },
});
