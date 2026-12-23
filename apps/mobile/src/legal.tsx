import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { colors, rtl, T } from './ui';

/** The published pages. Both are served by the web app and are the same words a reviewer is shown. */
export const PRIVACY_URL = 'https://motobas-web.onrender.com/privacy';
export const TERMS_URL = 'https://motobas-web.onrender.com/terms';
/** The address on the site's contact and privacy pages. Used when a clinic account cannot be deleted from the app. */
export const SUPPORT_EMAIL = 'johanydeep779@gmail.com';

/** One tappable line that opens a published page in the phone's browser. */
export function LegalLink({ label, url }: { label: string; url: string }) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={() => void Linking.openURL(url)}
      style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]}
    >
      <T size={16} bold style={{ color: colors.brand }}>
        {label}
      </T>
      <T size={16} muted>
        ‹
      </T>
    </Pressable>
  );
}

/**
 * The two pages every store asks for, reachable from inside the app: Apple wants the privacy policy reachable, and a
 * patient looking for it should not have to guess that it lives on the website.
 */
export function LegalLinks() {
  return (
    <View style={s.wrap}>
      <LegalLink label="سياسة الخصوصية" url={PRIVACY_URL} />
      <View style={s.sep} />
      <LegalLink label="شروط الاستخدام" url={TERMS_URL} />
    </View>
  );
}

/**
 * The medical boundary, said inside the app and not only on the website: a store reviewer looks for it, and the person
 * who just picked a slot is the one who most needs to read it. The wording is the terms page's wording, so the app and
 * `/terms` cannot drift apart, and it is deliberately short: it sits above the confirm button on a short phone.
 */
export function MedicalNotice() {
  return (
    <View style={s.med} accessibilityRole="summary">
      <T bold size={14}>
        الحجز مش نصيحة طبية
      </T>
      <T muted size={13}>
        التطبيق دليل وحجز مواعيد. المعلومات والأسعار والمواعيد للاسترشاد بس، ومش بديل عن الكشف عند دكتور.
      </T>
      <T muted size={13}>
        لو الحالة طارئة، اتصل بالإسعاف على 123 فورًا، أو روح أقرب مستشفى. التطبيق مش وسيلة طوارئ.
      </T>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: 14, overflow: 'hidden' },
  row: { flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, minHeight: 52 },
  sep: { height: 1, backgroundColor: colors.line },
  med: { backgroundColor: colors.wash, borderWidth: 1, borderColor: colors.line, borderRadius: 12, padding: 12, gap: 4 },
});
