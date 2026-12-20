/**
 * The colours and the logo the site ships with, and the two text colours every choice is measured against.
 *
 * These are the values the site has drawn since 20 December, moved out of the stylesheet and into a row he can edit.
 * A null column reads as the value here, so a fresh database, a rollback or a cleared field all render the site the
 * way it looks today instead of leaving it without a colour.
 */
export const SITE_APPEARANCE_ID = 'look';

/** The text colours the choices are measured against: white on the brand and the gradient, ink and muted on the page. */
export const TEXT = { white: '#FFFFFF', ink: '#10252F', muted: '#4A5F6A', accentInk: '#2A1B00' } as const;

export type AppearanceKey = 'brandColor' | 'brandDarkColor' | 'accentColor' | 'pageColor' | 'bandColor' | 'gradientStart' | 'gradientEnd';

export type SiteAppearance = Record<AppearanceKey, string> & { logoUrl: string | null };

/** What the site draws with today: the teal, the warm cream page, the band, and the gradient the share card carries. */
export const DEFAULT_APPEARANCE: SiteAppearance = {
  brandColor: '#0F6B66',
  brandDarkColor: '#073B38',
  accentColor: '#F2A93B',
  pageColor: '#FAF7F2',
  bandColor: '#F1E9DE',
  gradientStart: '#073B38',
  gradientEnd: '#0F6B66',
  logoUrl: null,
};

/** What the panel calls each one, so a swatch is recognisable without reading its hex. */
export const APPEARANCE_LABELS: Record<AppearanceKey, string> = {
  brandColor: 'اللون الأساسي (التركواز)',
  brandDarkColor: 'الغامق من الأساسي (العناوين)',
  accentColor: 'لون الأكشن (الزر الذهبي)',
  pageColor: 'خلفية الصفحة',
  bandColor: 'شريط الأقسام',
  gradientStart: 'بداية الجراديانت',
  gradientEnd: 'نهاية الجراديانت',
};

/** The two colours each choice has to stay readable against, and the ratio the site promises. */
export const APPEARANCE_CONTRAST: Record<AppearanceKey, { against: string; min: number; why: string }> = {
  brandColor: { against: TEXT.white, min: 4.5, why: 'الكلام الأبيض على اللون الأساسي لازم يفضل مقروء (٤.٥:١).' },
  brandDarkColor: { against: TEXT.white, min: 4.5, why: 'الكلام الأبيض على الغامق لازم يفضل مقروء (٤.٥:١).' },
  accentColor: { against: TEXT.accentInk, min: 4.5, why: 'الكلام على الزر الذهبي لازم يفضل مقروء (٤.٥:١).' },
  pageColor: { against: TEXT.ink, min: 4.5, why: 'النص الأساسي على خلفية الصفحة لازم يفضل مقروء (٤.٥:١).' },
  bandColor: { against: TEXT.muted, min: 4.5, why: 'الملاحظات الصغيرة على شريط الأقسام لازم تفضل مقروءة (٤.٥:١).' },
  gradientStart: { against: TEXT.white, min: 4.5, why: 'الكلام الأبيض على بداية الجراديانت لازم يفضل مقروء (٤.٥:١).' },
  gradientEnd: { against: TEXT.white, min: 4.5, why: 'الكلام الأبيض على نهاية الجراديانت لازم يفضل مقروء (٤.٥:١).' },
};
