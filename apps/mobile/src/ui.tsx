import { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, TextInputProps, View } from 'react-native';

export const colors = { ink: '#10252f', muted: '#465b66', line: '#dbe6ea', brand: '#0f6b66', brandDark: '#0a4a47', accent: '#f2a93b', soft: '#e3f3ef', wash: '#f1f7f7', danger: '#a83232', white: '#fff' };
/** Shared shape tokens so the app matches the web theme: 16 cards, 14 buttons and fields. */
export const shape = { rCard: 16, rBtn: 14, rPill: 999 };
const lift = { shadowColor: '#0b2a30', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 };
export const rtl = { writingDirection: 'rtl' as const, textAlign: 'right' as const };
/** The bottom tab bar's own height, so a scrolling screen can leave room for it instead of guessing. */
export const TAB_BAR_HEIGHT = 56;

export const T = ({ children, style, bold, muted, size, lines }: { children: ReactNode; style?: object; bold?: boolean; muted?: boolean; size?: number; lines?: number }) =>
  <Text numberOfLines={lines} style={[rtl, { color: muted ? colors.muted : colors.ink, fontWeight: bold ? '700' : '400', fontSize: size ?? 16 }, style]}>{children}</Text>;

export function Btn({ label, onPress, kind = 'primary', disabled, busy, testID }: { label: string; onPress: () => void; kind?: 'primary' | 'danger' | 'ghost'; disabled?: boolean; busy?: boolean; testID?: string }) {
  const bg = kind === 'danger' ? colors.danger : kind === 'ghost' ? colors.white : colors.brand;
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }} onPress={onPress} disabled={disabled || busy} style={({ pressed }) => [s.btn, { backgroundColor: bg, opacity: disabled || busy ? 0.5 : pressed ? 0.85 : 1, borderWidth: kind === 'ghost' ? 1 : 0, borderColor: colors.line }]}>
    {busy ? <ActivityIndicator color={colors.white} /> : <Text style={{ color: kind === 'ghost' ? colors.brand : colors.white, fontWeight: '700', fontSize: 17 }}>{label}</Text>}
  </Pressable>;
}

/** `hideLabel` drops the visible caption on very short screens; the input keeps it as its accessibility label. */
export const Field = (p: TextInputProps & { label: string; hideLabel?: boolean }) => <View style={{ gap: 6 }}>
  {p.hideLabel ? null : <T bold size={15}>{p.label}</T>}
  <TextInput accessibilityLabel={p.label} {...p} placeholderTextColor={colors.muted} style={[s.input, rtl, p.style]} />
</View>;

/**
 * One row of chips that scrolls sideways instead of wrapping. Two wrapped rows of specialty chips cost about 76 points
 * on a short phone, which was exactly enough to push a service card's احجز موعد below the fold: the one button a
 * patient came for. The chips stay in a plain left-to-right row so the first one is on screen and the rest are one swipe
 * away; a right-to-left row would put its leading chips off the left edge of a scroll view, where they cannot be reached.
 */
// nestedScrollEnabled keeps a vertical drag that starts on the chips scrolling the page instead of being swallowed by
// this sideways scroller. On a short screen the chips sit where a finger naturally lands, so without it the list under
// them could not be reached at all (app flow 02-directory-and-place).
export const ChipRow = ({ children }: { children: ReactNode }) =>
  <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexDirection: 'row', gap: 8, paddingHorizontal: 1 }}>{children}</ScrollView>;

/** `tight` is for short screens only: the same card with less padding and tighter spacing, so its main button clears the tab bar. */
export const Card = ({ children, highlight, tight, testID }: { children: ReactNode; highlight?: boolean; tight?: boolean; testID?: string }) => <View testID={testID} style={[s.card, tight && s.cardTight, highlight && s.cardOn]}>{children}</View>;
/** One loading look for every screen, so a slow first call never shows an empty page. */
export const Loading = ({ text = 'جاري التحميل...' }: { text?: string }) =>
  <View style={{ padding: 24, gap: 10, alignItems: 'center' }}><ActivityIndicator color={colors.brand} /><T muted>{text}</T></View>;
/**
 * Shown instead of the plain spinner when the first call is taking more than a few seconds: on the free host the server
 * sleeps and the first request can take a minute, so the screen says what is happening rather than looking dead.
 */
export const Waking = () => <Card>
  <T bold>بنجهّز السيرفر...</T>
  <T muted size={14}>أول فتح بعد فترة سكون بياخد لحد دقيقة على الاستضافة المجانية. استنى شوية، مفيش داعي تقفل التطبيق.</T>
  <ActivityIndicator color={colors.brand} />
</Card>;
export const Notice = ({ text }: { text: string }) => text ? <View style={s.notice} accessibilityRole="alert" accessibilityLiveRegion="polite"><T>{text}</T></View> : null;
export const Chip = ({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) =>
  <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!active }} onPress={onPress} style={[s.chip, active && { backgroundColor: colors.brand, borderColor: colors.brand }]}><Text style={{ color: active ? colors.white : colors.ink, fontSize: 16 }}>{label}</Text></Pressable>;

export const fmtDateTime = (iso: string | null) => iso ? new Date(iso).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' }) : '';
export const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('ar-EG', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' });
/** Next n Cairo calendar days as YYYY-MM-DD. */
export function nextDays(n: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push(new Date(Date.now() + i * 86400_000).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }));
  return out;
}
/** "اليوم" / "بكرة" for the next two days, otherwise weekday + date. */
export function dayLabel(d: string): string {
  const days = nextDays(2);
  if (d === days[0]) return 'اليوم';
  if (d === days[1]) return 'بكرة';
  return new Date(`${d}T12:00:00+02:00`).toLocaleDateString('ar-EG', { weekday: 'short', day: 'numeric', month: 'short' });
}
export const statusAr: Record<string, string> = { PENDING: 'قيد المراجعة', CONFIRMED: 'مؤكد', CANCELLED: 'ملغي', EXPIRED: 'منتهي', REJECTED: 'مرفوض', COMPLETED: 'اكتمل', CHECKED_IN: 'وصل', NO_SHOW: 'لم يحضر' };

const s = StyleSheet.create({
  btn: { minHeight: 52, borderRadius: shape.rBtn, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  input: { borderWidth: 1, borderColor: '#cfdde2', borderRadius: shape.rBtn, padding: 14, minHeight: 50, fontSize: 18, backgroundColor: colors.white, color: colors.ink },
  card: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: shape.rCard, padding: 16, gap: 8, ...lift },
  cardTight: { padding: 11, gap: 4 },
  cardOn: { borderColor: colors.brand, borderWidth: 2, backgroundColor: colors.soft },
  notice: { backgroundColor: '#e9f3f2', borderRadius: 10, padding: 12 },
  chip: { borderWidth: 1, borderColor: colors.line, borderRadius: shape.rPill, paddingHorizontal: 16, paddingVertical: 10, minHeight: 46, justifyContent: 'center', backgroundColor: colors.white },
});
