/**
 * «صفحات القانون»: which of the three legal pages the site shows, and which one he has taken down for a rewrite.
 *
 * Every page ships visible. That is what keeps a fresh database, a rollback and a row nobody saved showing exactly the
 * pages the live site shows today: a null column reads as `true`, and only a deliberate save turns a page off.
 */
export const LEGAL_SETTINGS_ID = 'legal';

/** The three pages he can publish or hide, keyed by the name the site and the panel use for them. */
export const LEGAL_DOCS = ['privacy', 'terms', 'deletion'] as const;
export type LegalDocKey = (typeof LEGAL_DOCS)[number];

/** What each page is called, for the panel's rows and for the notice a hidden page shows. */
export const LEGAL_DOC_NAME_AR: Record<LegalDocKey, string> = {
  privacy: 'سياسة الخصوصية',
  terms: 'شروط الاستخدام',
  deletion: 'طلب حذف الحساب',
};

/** A page that is off says so instead of vanishing: a silent 404 reads like the site is broken. */
export const LEGAL_DOC_HIDDEN_AR: Record<LegalDocKey, string> = {
  privacy: 'صفحة سياسة الخصوصية متوقفة مؤقتًا لحد ما نراجعها. لو محتاج تفاصيل عن بياناتك، كلّمنا من صفحة «تواصل معنا».',
  terms: 'صفحة شروط الاستخدام متوقفة مؤقتًا لحد ما نراجعها. لو عندك سؤال عن شروط الحجز، كلّمنا من صفحة «تواصل معنا».',
  deletion: 'صفحة طلب حذف الحساب متوقفة مؤقتًا لحد ما نراجعها. لو عايز تحذف حسابك، كلّمنا من صفحة «تواصل معنا».',
};

/** A minute, like the other public settings reads: short enough that his save shows up on the next visit. */
export const LEGAL_SETTINGS_CACHE_SECONDS = 60;

export const LEGAL_REASON_MAX = 300;
