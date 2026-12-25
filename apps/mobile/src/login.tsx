import { ReactNode, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, TextInput, TextInputProps, View } from 'react-native';
import { Btn, colors, font, line, rtl, shape, space, T, TAP, type } from './ui';
import { BRAND_NAME, BRAND_SLOGAN } from './brand';
/** The head's gradient: one 209-byte PNG, stretched over the band at any width. */
import GRADIENT from '../assets/login-gradient.png';

/**
 * The door, on the phone: the same shape the site's login screens have (apps/web/app/_components/LoginForm.tsx), so a
 * member of staff who signs in on the site and on the app reads one design and not two.
 *
 * The head is the brand's teal gradient, the one asset this adds, a 8×256 PNG stretched, because React Native has no
 * gradient of its own and a paid or extra library is not worth one band, with a soft wave handing the eye to the card.
 * The fields carry a mark, the password carries a reveal, the refusal sits under the field it is about, and the button
 * locks and spins while it works.
 */



const MARKS = 18;

/** A person, drawn from two views: nothing to fetch, nothing to keep in step with an icon set the app does not have. */
function PersonMark() {
  return (
    <View style={{ width: MARKS, height: MARKS, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: 7, height: 7, borderRadius: 4, borderWidth: 1.6, borderColor: colors.muted }} />
      <View
        style={{
          width: 13,
          height: 6,
          marginTop: 1.5,
          borderWidth: 1.6,
          borderBottomWidth: 0,
          borderColor: colors.muted,
          borderTopLeftRadius: 7,
          borderTopRightRadius: 7,
        }}
      />
    </View>
  );
}

/** A keyhole: the body, then the shackle over it. */
function LockMark() {
  return (
    <View style={{ width: MARKS, height: MARKS, alignItems: 'center', justifyContent: 'flex-end' }}>
      <View
        style={{
          width: 9,
          height: 7,
          marginBottom: -1.5,
          borderWidth: 1.6,
          borderBottomWidth: 0,
          borderColor: colors.muted,
          borderTopLeftRadius: 5,
          borderTopRightRadius: 5,
        }}
      />
      <View style={{ width: 14, height: 10, borderWidth: 1.6, borderColor: colors.muted, borderRadius: 3 }} />
    </View>
  );
}

/**
 * One field of the door: its label, its mark, its control, and its own refusal underneath. `error` never replaces the
 * field, so the person can read what they typed and why it was refused in one look.
 */
export function LoginField({
  label,
  kind,
  error,
  style,
  ...rest
}: TextInputProps & { label: string; kind: 'person' | 'lock'; error?: string }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: space.xs }}>
      <T bold size={type.micro}>
        {label}
      </T>
      <View style={s.control}>
        <View style={s.mark} pointerEvents="none">
          {kind === 'person' ? <PersonMark /> : <LockMark />}
        </View>
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={colors.muted}
          {...rest}
          onFocus={(e) => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          style={[s.input, rtl, focused && s.inputFocus, !!error && s.inputError, rest.style]}
        />
      </View>
      {error ? (
        <T
          size={type.micro}
          style={{ color: colors.danger, fontFamily: font.bold }}
        >
          {error}
        </T>
      ) : null}
    </View>
  );
}

/** The reveal: the words rather than a drawn eye, because Arabic is the product's language and «إظهار» is unambiguous. */
export function RevealToggle({ show, onPress }: { show: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
      accessibilityState={{ selected: show }}
      onPress={onPress}
      hitSlop={8}
      style={{ alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' }}
    >
      <T size={type.small} style={{ color: colors.brand, fontFamily: font.semi }}>
        {show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
      </T>
    </Pressable>
  );
}

/**
 * «نسيت كلمة المرور؟» opens the truth on the screen it belongs to. The platform sends no reset mail, so there is no
 * button that pretends to send one: the words say who resets this door's passwords.
 */
export function ForgotPassword({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ marginTop: space.lg }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={{ minHeight: TAP, justifyContent: 'center' }}
      >
        <T size={type.small} style={{ color: colors.brand, fontFamily: font.semi }}>
          {open ? 'نسيت كلمة المرور؟ ▲' : 'نسيت كلمة المرور؟ ▼'}
        </T>
      </Pressable>
      {open ? (
        <T size={type.small} muted style={{ marginTop: space.xs }}>
          {text}
        </T>
      ) : null}
    </View>
  );
}

/** Who resets a clinic or staff password: the place's manager, or the platform when the manager is not around. */
export const STAFF_RECOVERY =
  'كلمة المرور بتتغير عن طريق مدير المكان، أو عن طريق إدارة ميعاد لو المدير مش متاح. مفيش رسالة استرجاع بتتبعت لوحدها: ابعت من صفحة «تواصل ودعم» على الموقع البريد أو رقم الموبايل اللي بتدخل بيه واسم المكان، وهنبعتلك كلمة مرور مؤقتة تغيّرها أول دخول.';

/** The platform admin's own door: nobody inside the site can reset it. */
export const ADMIN_RECOVERY =
  'حساب الإدارة بيتعمل على سيرفر المنصة، ومفيش استرجاع من التطبيق. لو نسيت كلمة المرور، اطلب من مسؤول المنصة يعملها من جديد من السيرفر.';

/**
 * The screen itself: the brand head, the wave, then the card with the form. It scrolls, because a short phone with the
 * keyboard up has no room for a card of four rows, and the recovery line at the foot must stay reachable.
 */
export function LoginScaffold({
  title,
  intro,
  recovery,
  children,
}: {
  title: string;
  intro?: string;
  recovery?: string;
  children: ReactNode;
}) {
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.wash }}
      contentContainerStyle={{ paddingBottom: space.xxl }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
    >
      <View style={s.hero}>
        <Image source={GRADIENT} style={StyleSheet.absoluteFill} resizeMode="stretch" />
        <View style={s.heroIn}>
          <T bold size={type.h1} style={{ color: colors.white }}>
            {BRAND_NAME}
          </T>
          <T size={type.micro} style={{ color: '#D6EDE9' }}>
            {BRAND_SLOGAN}
          </T>
          <T bold size={type.h2} style={{ color: colors.white, marginTop: space.md }}>
            {title}
          </T>
          {intro ? (
            <T size={type.small} style={{ color: '#D6EDE9', marginTop: space.xs }}>
              {intro}
            </T>
          ) : null}
        </View>
        <View style={s.wave} pointerEvents="none" />
      </View>
      <View style={s.card}>
        {children}
        {recovery ? <ForgotPassword text={recovery} /> : null}
      </View>
    </ScrollView>
  );
}

/** The submit of the door: the system's one primary action, full width, locked and spinning while it works. */
export function LoginSubmit({ label, busy, disabled, onPress }: { label: string; busy: boolean; disabled: boolean; onPress: () => void }) {
  return (
    <View style={{ marginTop: space.sm }}>
      <Btn label={label} onPress={onPress} busy={busy} disabled={disabled} size="lg" />
    </View>
  );
}

const s = StyleSheet.create({
  hero: {
    paddingBottom: space.xxl + 8,
    backgroundColor: colors.brandDark,
  },
  heroIn: {
    paddingHorizontal: space.lg,
    paddingTop: space.xl,
    paddingBottom: space.lg,
    gap: 2,
  },
  // A dome rather than a line: the card's own page colour, raised into the band, so the eye crosses a soft curve.
  wave: {
    position: 'absolute',
    left: -24,
    right: -24,
    bottom: -26,
    height: 52,
    borderTopLeftRadius: 320,
    borderTopRightRadius: 320,
    backgroundColor: colors.wash,
  },
  card: {
    marginHorizontal: space.lg,
    marginTop: -space.sm,
    padding: space.lg,
    gap: space.md,
    backgroundColor: colors.surface,
    borderRadius: shape.rCard,
    borderWidth: 1,
    borderColor: colors.line,
  },
  control: { position: 'relative', justifyContent: 'center' },
  mark: { position: 'absolute', right: space.md, zIndex: 1, alignItems: 'center', justifyContent: 'center' },
  input: {
    borderWidth: 1.5,
    borderColor: colors.lineStrong,
    borderRadius: shape.rField,
    paddingRight: space.md + MARKS + space.sm,
    paddingLeft: space.md,
    paddingVertical: 10,
    minHeight: TAP,
    fontSize: type.body,
    lineHeight: line[type.body],
    fontFamily: font.reg,
    backgroundColor: colors.surface,
    color: colors.ink,
  },
  inputFocus: {
    borderColor: colors.brand,
    shadowColor: colors.brand,
    shadowOpacity: 0.25,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 0 },
    elevation: 1,
  },
  inputError: { borderColor: colors.danger },
});
