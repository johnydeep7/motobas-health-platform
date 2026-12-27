import { ReactNode, useState } from 'react';
import { formatPrice } from './facility';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, TextInputProps, View } from 'react-native';

/**
 * The same tokens the web app uses (apps/web/app/tokens.css), so a colour or a radius means the same thing on both.
 * Contrast is measured, not eyeballed: white on brand 6.33, ink on wash 14.67, muted on white 6.70, and the accent
 * only ever carries dark ink (accentInk on accent 8.38). White on the accent is 2.00 and is never used.
 */
export const colors = {
  ink: '#10252F',
  muted: '#4A5F6A',
  line: '#D8E4E2',
  lineStrong: '#B9CCC8',
  brand: '#0F6B66',
  brandDark: '#073B38',
  brandSoft: '#E8F3F1',
  brand100: '#CFE6E2',
  accent: '#F2A93B',
  accentInk: '#2A1B00',
  soft: '#E8F3F1',
  wash: '#F4F7F6',
  surface: '#FFFFFF',
  surface2: '#F8FAF9',
  danger: '#A83232',
  dangerSoft: '#FBEDED',
  success: '#0F6B4F',
  successSoft: '#E6F4EE',
  warn: '#8A5A00',
  warnSoft: '#FDF2DE',
  white: '#fff',
};
/** The five radii from the design system: badge 8, field 12, button 12, card 16, pill 999. Nothing else. */
export const shape = { rBadge: 8, rField: 12, rCard: 16, rBtn: 12, rPill: 999 };
/** The eight spacing values from the design system, 4px apart. A gap or a padding is one of these, never a number between. */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xl3: 48, xl4: 64 };
/**
 * The site's own scale (apps/web/app/tokens.css): body 17, small 15, micro 13, headings 19 to 26. The app used to run
 * one step smaller everywhere, which is most of why it read lighter and tighter than the site on the same phone.
 */
export const type = { display: 30, h1: 26, h2: 21, h3: 19, body: 17, small: 15, micro: 13 };
/**
 * One fixed line height per step, from apps/web/app/tokens.css: 26/32, 21/28, 19/26, 17/26, 15/22, 13/20. The site
 * stopped clamping these on a phone, so the app reads the same rhythm instead of computing a ratio per size.
 */
export const line = { 30: 38, 26: 32, 21: 28, 19: 26, 17: 26, 15: 22, 13: 20 } as Record<number, number>;
/** Numbers line up: counts, prices and times never shift a digit (the site's .tnum). */
export const tnum = { fontVariant: ['tabular-nums'] as const };
/**
 * The site sets body text at 1.75 leading and headings at 1.3. Arabic needs that leading: at the browser default the
 * descenders of one line sit on the ascenders of the next. Every text style gets its leading from here unless it asks
 * for its own.
 */
export const leading = { body: 1.75, heading: 1.3 };
/**
 * Cairo, the site's own typeface, bundled as three static weights (apps/mobile/assets/fonts). Android ignores
 * `fontWeight` on a custom family, so here a weight is a family name and every text style picks one through this map
 * instead of asking for a weight the platform would silently drop. The three files are subsets of the same family the
 * web app loads from Google Fonts, so a heading weighs the same on the phone as on the site. The site uses two weights,
 * 700 for secondary text and 800 for headings, so `semi` and `bold` both name the 700 file and nothing ships a 600.
 */
export const font = { reg: 'Cairo_400Regular', semi: 'Cairo_700Bold', bold: 'Cairo_800ExtraBold', heavy: 'Cairo_800ExtraBold' };
/** A thumb needs 44 points; 48 is the target used everywhere a control is tapped. */
export const TAP = 48;
/**
 * The site's shadow-md (0 1px 2px #0B2A3012, 0 8px 24px #0B2A3014). React Native takes one shadow per view, so this is
 * the second, larger layer: the close one is what the border already does at this size.
 */
const lift = { shadowColor: '#0b2a30', shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 8 }, elevation: 2 };
export const rtl = { writingDirection: 'rtl' as const, textAlign: 'right' as const };
/** The bottom tab bar's own height, so a scrolling screen can leave room for it instead of guessing. */
export const TAB_BAR_HEIGHT = 56;

export const T = ({
  children,
  style,
  bold,
  muted,
  size,
  lines,
  tnum: tabular,
}: {
  children: ReactNode;
  style?: object;
  bold?: boolean;
  muted?: boolean;
  size?: number;
  lines?: number;
  tnum?: boolean;
}) => {
  const fs = size ?? type.body;
  // A step has its own line height; anything off the six steps (a 12px mark, a 16px icon label) falls back to the
  // site's leading rule for its weight, so nothing is ever set at a ratio the site does not use.
  const lh = line[fs] ?? Math.round(fs * (bold ? leading.heading : leading.body));
  return (
    <Text
      numberOfLines={lines}
      style={[
        rtl,
        { color: muted ? colors.muted : colors.ink, fontFamily: bold ? font.bold : font.reg, fontSize: fs, lineHeight: lh },
        tabular && tnum,
        style,
      ]}
    >
      {children}
    </Text>
  );
};
/**
 * The site's «مميز» mark (apps/web/app/globals.css .paid-mark): the same word, colours and shape, so a paid or featured
 * place says so on the row itself, exactly as it does on the site. The app never reorders a list on its own - the order
 * comes from the API - and this only says out loud what the API already decided.
 */
export const Featured = () => <Text style={s.featured}>مميز</Text>;

export function Btn({
  label,
  onPress,
  kind = 'accent',
  size = 'md',
  disabled,
  busy,
  testID,
}: {
  label: string;
  onPress: () => void;
  /** The system's four kinds: accent is the one primary action on a screen, brand is a secondary that still carries
   *  weight, ghost is an outline, danger is destructive. `primary` is kept as an alias of accent for older callers. */
  kind?: 'accent' | 'brand' | 'ghost' | 'danger' | 'primary';
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  busy?: boolean;
  testID?: string;
}) {
  const k = kind === 'primary' ? 'accent' : kind;
  const bg = k === 'danger' ? colors.danger : k === 'brand' ? colors.brand : k === 'ghost' ? colors.surface : colors.accent;
  const fg = k === 'ghost' ? colors.brandDark : k === 'accent' ? colors.accentInk : colors.white;
  // Three sizes, as on the site: sm 36, md 48 (the tap minimum), lg 56.
  const sizeStyle = size === 'sm' ? s.btnSm : size === 'lg' ? s.btnLg : null;
  const sizeText = size === 'sm' ? type.micro : type.body;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!(disabled || busy), busy: !!busy }}
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        s.btn,
        sizeStyle,
        {
          backgroundColor: bg,
          borderColor: k === 'ghost' ? colors.lineStrong : bg,
          opacity: disabled || busy ? 0.55 : 1,
          transform: pressed && !disabled && !busy ? [{ translateY: 1 }] : undefined,
        },
      ]}
    >
      {busy ? (
        <ActivityIndicator color={fg} />
      ) : (
        <Text style={{ color: fg, fontFamily: font.semi, fontSize: sizeText, lineHeight: line[sizeText] }}>{label}</Text>
      )}
    </Pressable>
  );
}

/** `hideLabel` drops the visible caption on very short screens; the input keeps it as its accessibility label. */
export const Field = (p: TextInputProps & { label: string; hideLabel?: boolean; help?: string; error?: string }) => {
  const { label, hideLabel, help, error, ...rest } = p;
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: space.xs }}>
      {hideLabel ? null : (
        <T bold size={type.micro}>
          {label}
        </T>
      )}
      <TextInput
        accessibilityLabel={label}
        {...rest}
        onFocus={(e) => {
          setFocused(true);
          rest.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          rest.onBlur?.(e);
        }}
        placeholderTextColor={colors.muted}
        style={[s.input, rtl, focused && s.inputFocus, !!error && s.inputError, rest.style]}
      />
      {/* The error sits under the control and never replaces the help line, so a person can read both. */}
      {help ? (
        <T size={type.micro} muted>
          {help}
        </T>
      ) : null}
      {error ? (
        <Text
          style={{
            fontFamily: font.bold,
            fontSize: type.micro,
            lineHeight: line[type.micro],
            color: colors.danger,
            writingDirection: 'rtl',
            textAlign: 'right',
          }}
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
};

/**
 * One row of chips that scrolls sideways instead of wrapping. Two wrapped rows of specialty chips cost about 76 points
 * on a short phone, which was exactly enough to push a service card's احجز ميعاد below the fold: the one button a
 * patient came for. The chips stay in a plain left-to-right row so the first one is on screen and the rest are one swipe
 * away; a right-to-left row would put its leading chips off the left edge of a scroll view, where they cannot be reached.
 */
// nestedScrollEnabled keeps a vertical drag that starts on the chips scrolling the page instead of being swallowed by
// this sideways scroller. On a short screen the chips sit where a finger naturally lands, so without it the list under
// them could not be reached at all (app flow 02-directory-and-place).
export const ChipRow = ({ children }: { children: ReactNode }) => (
  <ScrollView
    horizontal
    nestedScrollEnabled
    showsHorizontalScrollIndicator={false}
    keyboardShouldPersistTaps="handled"
    style={s.chipRow}
    contentContainerStyle={{ flexDirection: 'row', gap: 8, paddingHorizontal: 1 }}
  >
    {children}
  </ScrollView>
);

/** `tight` is for short screens only: the same card with less padding and tighter spacing, so its main button clears the tab bar. */
export const Card = ({
  children,
  highlight,
  tight,
  testID,
}: {
  children: ReactNode;
  highlight?: boolean;
  tight?: boolean;
  testID?: string;
}) => (
  <View testID={testID} style={[s.card, tight && s.cardTight, highlight && s.cardOn]}>
    {children}
  </View>
);
/** One loading look for every screen, so a slow first call never shows an empty page. */
export const Loading = ({ text = 'لحظة...' }: { text?: string }) => (
  <View style={{ padding: 24, gap: 10, alignItems: 'center' }}>
    <ActivityIndicator color={colors.brand} />
    <T muted>{text}</T>
  </View>
);
/**
 * Shown instead of the plain spinner when the first call is taking more than a few seconds: on the free host the server
 * sleeps and the first request can take a minute, so the screen says what is happening rather than looking dead.
 */
export const Waking = () => (
  <Card>
    <T bold>بنجهّز الموقع...</T>
    <T muted size={14}>
      أول فتح بعد فترة سكون بياخد لحد دقيقة على الاستضافة المجانية. استنى شوية، مفيش داعي تقفل التطبيق.
    </T>
    <ActivityIndicator color={colors.brand} />
  </Card>
);
export const Notice = ({ text }: { text: string }) =>
  text ? (
    <View style={s.notice} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <T>{text}</T>
    </View>
  ) : null;
/** Latin digits inside an Arabic line break bidi order, so counts read in Arabic-Indic digits like the rest of the app. */
export const arNum = (n: number | string) => String(n).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
/**
 * A rating average as the reader reads it: a word for a whole or a half rating, digits for anything else.
 *
 * «٥» in Arabic-Indic is a circle, so a five star average written as a digit reads as a zero on the screen that is
 * meant to say the doctor is rated well. «خمسة» cannot be misread. Same rule as the web app's ratingWords.
 */
export const ratingWords = (average: number | null): string => {
  if (average === null || Number.isNaN(average)) return '—';
  const words = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة'];
  const value = Math.round(average * 10) / 10;
  const whole = Math.floor(value);
  const rest = Math.round((value - whole) * 10) / 10;
  if (rest === 0 && words[whole]) return words[whole];
  if (rest === 0.5 && words[whole]) return `${words[whole]} ونصف`;
  return arNum(value);
};

/** A price in the same digits as the rest of the app: formatPrice owns the wording, this owns the numerals. */
export const priceAr = (price: number | string | null | undefined, currency?: string | null) => arNum(formatPrice(price, currency));

export const Chip = ({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ selected: !!active }}
    onPress={onPress}
    style={[s.chip, active && { backgroundColor: colors.brand, borderColor: colors.brand }]}
  >
    <Text
      style={[
        {
          color: active ? colors.white : colors.ink,
          fontSize: type.small,
          lineHeight: line[type.small],
          fontFamily: active ? font.semi : font.reg,
        },
        tnum,
      ]}
    >
      {label}
    </Text>
  </Pressable>
);

/**
 * The site's back affordance: a small link at the leading edge, not a full-width button. The button version took a whole
 * band at the top of every screen and pushed the screen's own title down.
 */
export const BackLink = ({ label = 'رجوع', onPress }: { label?: string; onPress: () => void }) => (
  <Pressable
    accessibilityRole="link"
    accessibilityLabel={label}
    onPress={onPress}
    hitSlop={8}
    style={{ alignSelf: 'flex-end', flexDirection: 'row-reverse', alignItems: 'center', gap: 4, minHeight: 32 }}
  >
    <T size={type.h3} style={{ color: colors.brand }}>
      ‹
    </T>
    <T size={type.small} style={{ color: colors.brand }}>
      {label}
    </T>
  </Pressable>
);

/** A section heading the way the site draws it: a 21 heading over a muted 15 line, never a heading alone. */
export const SectionTitle = ({ title, sub }: { title: string; sub?: string }) => (
  <View style={{ gap: 2 }}>
    <T bold size={type.h2}>
      {title}
    </T>
    {sub ? (
      <T muted size={type.small}>
        {sub}
      </T>
    ) : null}
  </View>
);

/**
 * The site's empty state: a dashed card, centred, with a 19 heading, a 15 line and the action under them. A screen with
 * nothing to show says so in this shape everywhere, instead of each screen inventing a notice.
 */
export const EmptyState = ({ title, body, action }: { title: string; body?: string; action?: ReactNode }) => (
  <View style={s.empty}>
    <T bold size={type.h3} style={{ textAlign: 'center', color: colors.brandDark }}>
      {title}
    </T>
    {body ? (
      <T muted size={type.small} style={{ textAlign: 'center' }}>
        {body}
      </T>
    ) : null}
    {action}
  </View>
);

export const fmtDateTime = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' }) : '';
export const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('ar-EG', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' });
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
export const statusAr: Record<string, string> = {
  PENDING: 'قيد المراجعة',
  CONFIRMED: 'مؤكد',
  CANCELLED: 'ملغي',
  EXPIRED: 'منتهي',
  REJECTED: 'مرفوض',
  COMPLETED: 'اكتمل',
  CHECKED_IN: 'وصل',
  NO_SHOW: 'لم يحضر',
};

const s = StyleSheet.create({
  btn: {
    minHeight: TAP,
    borderRadius: shape.rBtn,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg + 4,
    paddingVertical: 10,
    borderWidth: 1.5,
  },
  btnSm: { minHeight: 36, paddingHorizontal: space.lg - 2, paddingVertical: 6 },
  btnLg: { minHeight: 56, paddingHorizontal: space.xl + 2, paddingVertical: 14 },
  input: {
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    borderRadius: shape.rField,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    minHeight: TAP,
    fontSize: type.body,
    lineHeight: line[type.body],
    fontFamily: font.reg,
    backgroundColor: colors.surface,
    color: colors.ink,
  },
  // The focus ring from the system: the brand border plus the 3px halo, drawn as a shadow on the phone.
  inputFocus: {
    borderColor: colors.brand,
    shadowColor: colors.brand,
    shadowOpacity: 0.25,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 0 },
    elevation: 1,
  },
  inputError: { borderColor: colors.danger },
  // The site's paid-mark: amber pill, dark amber text, 12 bold. It reads as a label and never as a button.
  featured: {
    fontFamily: font.bold,
    fontSize: 12,
    lineHeight: 18,
    color: '#7a4c00',
    backgroundColor: '#fff3d6',
    borderWidth: 1,
    borderColor: '#f0d9a8',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: shape.rCard,
    padding: 16,
    gap: 8,
    ...lift,
  },
  cardTight: { padding: 11, gap: 4 },
  cardOn: { borderColor: colors.brand, borderWidth: 2, backgroundColor: colors.soft },
  notice: { backgroundColor: colors.brandSoft, borderRadius: 12, padding: 12 },
  chip: {
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    borderRadius: shape.rPill,
    paddingHorizontal: space.lg,
    paddingVertical: 8,
    minHeight: 44,
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  /** The row reads right to left, like every line around it: the first chip sits at the right edge and the rest run
   *  leftwards, so a long row starts where an Arabic reader starts and the cut edge shows there is more. */
  chipRow: { direction: 'rtl' },
  empty: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.lineStrong,
    borderRadius: shape.rCard,
    backgroundColor: colors.surface,
    padding: 24,
    gap: 8,
    alignItems: 'center',
  },
});
