/**
 * The admin panel's sections: the table, and nothing that reads it.
 *
 * It sits in its own file because of how duplication is measured: forty-three labels written as pairs are, to a token
 * based detector, one pair written forty-three times, so a metric that says "duplicated" about a list of Arabic section
 * names tells a reviewer nothing about the code. `sonar-project.properties` leaves this one file out of that count for
 * the same reason it leaves `packages/contracts/src/texts.ts` out. Everything that searches, counts or labels these
 * sections lives in `groups.ts`, which is measured like any other code.
 */
export const SECTION_GROUPS = [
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
      ['waitlist', 'قايمة الانتظار'],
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
      ['items', 'بنود الفروع والأسعار'],
      ['services', 'الخدمات'],
      ['doctors', 'الأطباء'],
      ['specialties', 'التخصصات'],
      ['diagnosis', 'وسوم التشخيص'],
      ['forms', 'نماذج التخصصات'],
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
      ['lab', 'طوابير المعمل'],
      ['bookingcodes', 'كود واتساب للحجز'],
      ['whatsapp', 'واتساب مباشر'],
      ['followups', 'متابعة المرضى'],
      ['reviews', 'تقييمات المرضى'],
      ['inbox', 'الرسائل والطلبات'],
      ['users', 'المستخدمين'],
      ['patients', 'حسابات المرضى'],
      ['medicalrecord', 'الملف الطبي'],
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

/** A section's key, taken from the one list above so a section cannot exist in one place and not the other. */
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
