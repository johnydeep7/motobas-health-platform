/**
 * The admin panel's sections, in the order and the groups the panel already had.
 *
 * They live here rather than inside `page.tsx` because two screens draw them now: the panel's own tab strip on a wide
 * screen, and the sections screen a phone opens on. One list means the phone cannot show a section the panel does not
 * have, and a section added to the panel is on the phone the same day.
 */
const SECTION_GROUPS = [
  {
    title: 'تحكم الموقع',
    tabs: [
      ['site', 'الشكل والهوية'],
      ['sitehome', 'النصوص والأقسام'],
      ['visibility', 'الظهور'],
      ['seo', 'ظهورك على جوجل'],
      ['reports', 'تقارير المؤسسة'],
      ['plans', 'خطط العيادة والتجربة'],
      ['rules', 'قواعد المنصة'],
      ['texts', 'النصوص'],
      ['legal', 'صفحات القانون'],
      ['stages', 'المراحل والميزات'],
    ],
  },
  {
    title: 'الصفحة الرئيسية',
    tabs: [
      ['home', 'الرئيسية'],
      ['blocks', 'الأفضل وآراء العملاء'],
      ['featured', 'المتميزين'],
    ],
  },
  {
    title: 'المنشآت والخدمات',
    tabs: [
      ['orgs', 'المنشآت والفروع'],
      ['pages', 'صفحات المنشآت'],
      ['services', 'الخدمات'],
      ['doctors', 'الأطباء'],
      ['specialties', 'التخصصات'],
      ['diagnosis', 'وسوم التشخيص'],
    ],
  },
  {
    title: 'الأماكن',
    tabs: [
      ['listings', 'الأماكن'],
      ['claims', 'طلبات استلام الصفحات'],
      ['review', 'طلبات تعديل المنشآت'],
      ['places', 'القرى والمراكز'],
    ],
  },
  {
    title: 'الحجوزات والناس والمدفوعات',
    tabs: [
      ['bookings', 'الحجوزات'],
      ['bookingcodes', 'كود واتساب للحجز'],
      ['followups', 'متابعة المرضى'],
      ['reviews', 'تقييمات المرضى'],
      ['inbox', 'الرسائل والطلبات'],
      ['users', 'المستخدمين'],
      ['patients', 'حسابات المرضى'],
      ['payments', 'المدفوعات'],
    ],
  },
  {
    title: 'التقارير والإعلانات والأمان وحسابي',
    tabs: [
      ['analytics', 'الزيارات'],
      ['audit', 'سجل الإدارة'],
      ['growth', 'المفاتيح والمساحات'],
      ['announcements', 'الإعلانات'],
      ['contact', 'التواصل والناف بار'],
      ['security', 'الأمان والتنبيهات'],
      ['account', 'حسابي وكلمة المرور'],
    ],
  },
] as const;

/** A section's key, taken from the one list below so a section cannot exist in one place and not the other. */
export type AdminTab = (typeof SECTION_GROUPS)[number]['tabs'][number][0];

export type AdminGroup = { title: string; tabs: [AdminTab, string][] };

/** The panel's sections, in the order and the groups the panel shows them. This is the only list of them. */
export const GROUPS: AdminGroup[] = SECTION_GROUPS.map((group) => ({
  title: group.title,
  tabs: group.tabs.map(([key, label]) => [key, label] as [AdminTab, string]),
}));

/** Every section's key, in the panel's order: the panel's tab strip reads it. Derived, never typed twice. */
export const TAB_KEYS: readonly AdminTab[] = GROUPS.flatMap((group) => group.tabs.map(([key]) => key));

/** Every section, flat, in the order the panel lists it: what the search reads. */
export const SECTIONS: { key: AdminTab; label: string; group: string }[] = GROUPS.flatMap((group) =>
  group.tabs.map(([key, label]) => ({ key, label, group: group.title })),
);

/** A section's name, from its key. A screen that only holds a key still says what it is. */
export function sectionLabel(key: AdminTab): string {
  return SECTIONS.find((s) => s.key === key)?.label ?? key;
}

/**
 * What is waiting in each section, as the API counts it.
 *
 * Only the sections that really have a queue are here, and each number is the same count the section's own list shows:
 * messages nobody has answered, bookings still waiting for a decision, places waiting to be claimed, facility edits
 * waiting to be published. A section with no queue has no number anywhere in this file, so the screen cannot print a
 * zero, a guess, or a number that means something else than the list it opens.
 */
export type SectionCounts = {
  inbox: number;
  bookings: number;
  claims: number;
  review: number;
};

export const COUNTED_SECTIONS: { key: AdminTab; count: keyof SectionCounts; icon: 'mail' | 'calendar' | 'shield' | 'pencil' }[] = [
  { key: 'inbox', count: 'inbox', icon: 'mail' },
  { key: 'bookings', count: 'bookings', icon: 'calendar' },
  { key: 'claims', count: 'claims', icon: 'shield' },
  { key: 'review', count: 'review', icon: 'pencil' },
];

/** The letters a search should not care about: tashkeel, and the shapes of alef, yeh and teh marbuta people type. */
export function normalizeSearch(text: string): string {
  return text
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * The sections a search keeps, in their groups and order, with a group that kept nothing left out entirely.
 *
 * A query matches the section's own name. An empty query keeps everything, which is what the screen shows before anyone
 * types: the groups are not a result, they are the panel.
 */
export function filterGroups(query: string): { title: string; tabs: [AdminTab, string][] }[] {
  const needle = normalizeSearch(query);
  if (!needle) return GROUPS;
  return GROUPS.map((group) => ({
    title: group.title,
    tabs: group.tabs.filter(([, label]) => normalizeSearch(label).includes(needle)),
  })).filter((group) => group.tabs.length > 0);
}

/** The sections with work waiting, biggest queue first, and never a section whose count is zero. */
export function pendingSections(
  counts: SectionCounts | null,
): { key: AdminTab; label: string; count: number; icon: 'mail' | 'calendar' | 'shield' | 'pencil' }[] {
  if (!counts) return [];
  return COUNTED_SECTIONS.map((section) => ({
    key: section.key,
    label: sectionLabel(section.key),
    count: counts[section.count] ?? 0,
    icon: section.icon,
  }))
    .filter((section) => section.count > 0)
    .sort((a, b) => b.count - a.count);
}

/**
 * «5 أقسام» و«قسم واحد»: Arabic counts a thing by how many of it there are, and a panel that says «1 أقسام» reads like
 * a machine wrote it. The digits are Latin, the way every number on the site is written.
 */
export function sectionCountLabel(count: number): string {
  if (count === 1) return 'قسم واحد';
  if (count === 2) return 'قسمين';
  if (count >= 3 && count <= 10) return `${count} أقسام`;
  return `${count} قسم`;
}
