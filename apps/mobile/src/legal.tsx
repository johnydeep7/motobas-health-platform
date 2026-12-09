import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { colors, rtl, T } from './ui';

/** The published pages. Both are served by the web app and are the same words a reviewer is shown. */
export const PRIVACY_URL = 'https://motobas-web.onrender.com/privacy';
export const TERMS_URL = 'https://motobas-web.onrender.com/terms';
/** The address on the site's contact and privacy pages. Used when a clinic account cannot be deleted from the app. */
export const SUPPORT_EMAIL = 'johanydeep779@gmail.com';

/** One tappable line that opens a published page in the phone's browser. */
export function LegalLink({ label, url }: { label: string; url: string }) {
  return <Pressable accessibilityRole="link" accessibilityLabel={label} onPress={() => void Linking.openURL(url)} style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}>
    <T size={16} style={{ color: colors.brand, fontWeight: '700' }}>{label}</T>
    <T size={16} muted>‹</T>
  </Pressable>;
}

/**
 * The two pages every store asks for, reachable from inside the app: Apple wants the privacy policy reachable, and a
 * patient looking for it should not have to guess that it lives on the website.
 */
export function LegalLinks() {
  return <View style={s.wrap}>
    <LegalLink label="سياسة الخصوصية" url={PRIVACY_URL} />
    <View style={s.sep} />
    <LegalLink label="شروط الاستخدام" url={TERMS_URL} />
  </View>;
}

const s = StyleSheet.create({
  wrap: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: 14, overflow: 'hidden' },
  row: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, minHeight: 52 },
  sep: { height: 1, backgroundColor: colors.line },
});
