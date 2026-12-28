import { foldArabic } from '@motobas/contracts';

/**
 * The speciality layer over the directory.
 *
 * The places already carry a speciality as free text — «أسنان», «تحاليل طبية», «معمل تحاليل», «أطفال وحديثي الولادة»,
 * «نساء وتوليد وخصوبة». That is the taxonomy the data actually holds, so this file does not invent a new one: it maps
 * those labels onto the specialities a patient would look for, and keeps the place's own words for its page.
 *
 * The list below is the whole of the town's medical ground, not only the part that happens to have a place in it today.
 * A section with nothing in it yet is still a section a patient looks for, so it is on the list from the first day and
 * the pages say plainly that nothing is listed in it yet instead of hiding it. The list is seeded into the database by a
 * migration and edited from the admin panel after that, so adding a section never needs a deploy; this constant is the
 * seed and the fallback for the moment the table is empty.
 */

/** Arabic folding: the same normalisation the search uses, so «أنف وأذن» and «انف واذن» meet. */
export const foldSpecialty = (text: string): string => foldArabic(text, { digits: true });

/** A speciality or a kind of place, with the labels that belong to it. */
export type SpecialtyGroup = {
  key: string;
  nameAr: string;
  aliases: string[];
  /** A speciality a doctor practises, or a kind of place a patient goes to. The index heads them apart. */
  kind?: SpecialtyKind;
  /** Where the section sits in a list a patient reads: the ones a family looks for most come first. */
  sortOrder?: number;
};
export type SpecialtyKind = 'SPECIALITY' | 'PLACE_TYPE';

/** A speciality a patient picks, as the index and the home page need it. */
export type SpecialtyNode = SpecialtyGroup & { kind: SpecialtyKind; sortOrder: number };

/**
 * The sections, written as the words the places actually use. Order is the order the index shows them in.
 *
 * «علاج طبيعي» and «تغذية علاجية» are two sections and not one: a patient looking for a physiotherapist and a patient
 * looking for a diet plan are not looking for the same appointment, and the places wrote them together only because a
 * small clinic does both.
 */
export const SPECIALTY_GROUPS: SpecialtyNode[] = [
  {
    key: 'dental',
    nameAr: 'أسنان',
    kind: 'SPECIALITY',
    sortOrder: 10,
    aliases: ['أسنان', 'طب أسنان', 'تقويم أسنان', 'حشو وعلاج جذور', 'زراعة أسنان'],
  },
  {
    key: 'children',
    nameAr: 'أطفال',
    kind: 'SPECIALITY',
    sortOrder: 20,
    aliases: ['أطفال', 'أطفال وحديثي الولادة', 'أطفال وحديثي ولادة', 'جراحة أطفال', 'حديثي الولادة', 'طب الأطفال'],
  },
  {
    key: 'internal',
    nameAr: 'باطنة',
    kind: 'SPECIALITY',
    sortOrder: 30,
    aliases: ['باطنة', 'باطنة وقلب وحالات حرجة', 'ممارس عام', 'طب عام', 'باطنة عامة'],
  },
  {
    key: 'obgyn',
    nameAr: 'نساء وتوليد',
    kind: 'SPECIALITY',
    sortOrder: 40,
    aliases: ['نساء وتوليد', 'نساء وتوليد وخصوبة', 'نساء وتوليد وعقم وحقن مجهري', 'توليد', 'خصوبة وأطفال أنابيب'],
  },
  { key: 'ortho', nameAr: 'عظام', kind: 'SPECIALITY', sortOrder: 50, aliases: ['عظام', 'جراحة عظام', 'عظام ومفاصل'] },
  {
    key: 'ent',
    nameAr: 'أنف وأذن وحنجرة',
    kind: 'SPECIALITY',
    sortOrder: 60,
    aliases: ['أنف وأذن وحنجرة', 'أنف وأذن', 'حنجرة', 'أنف وأذن وحنجرة وتجميل الأنف'],
  },
  { key: 'eyes', nameAr: 'عيون', kind: 'SPECIALITY', sortOrder: 70, aliases: ['عيون', 'رمد', 'طب وجراحة العيون'] },
  {
    key: 'derma',
    nameAr: 'جلدية',
    kind: 'SPECIALITY',
    sortOrder: 80,
    aliases: ['جلدية', 'جلدية وتناسلية', 'جلدية وتجميل وليزر', 'جلدية وليزر'],
  },
  {
    key: 'cardio',
    nameAr: 'قلب وأوعية دموية',
    kind: 'SPECIALITY',
    sortOrder: 90,
    aliases: ['قلب', 'قلب وحالات حرجة', 'قلب وأوعية دموية', 'أوعية دموية'],
  },
  {
    key: 'internal-gastro',
    nameAr: 'جهاز هضمي وكبد',
    kind: 'SPECIALITY',
    sortOrder: 100,
    aliases: ['جهاز هضمي وكبد', 'باطنة وجهاز هضمي وكبد ومناظير', 'جهاز هضمي', 'كبد', 'مناظير الجهاز الهضمي'],
  },
  {
    key: 'neuro',
    nameAr: 'مخ وأعصاب',
    kind: 'SPECIALITY',
    sortOrder: 110,
    aliases: ['مخ وأعصاب', 'مخ وأعصاب وطب نفسي', 'أعصاب', 'مخ وأعصاب أطفال'],
  },
  { key: 'psych', nameAr: 'طب نفسي', kind: 'SPECIALITY', sortOrder: 120, aliases: ['طب نفسي', 'نفسي', 'صحة نفسية', 'طب نفسي وإدمان'] },
  {
    key: 'rheuma',
    nameAr: 'روماتيزم ومفاصل',
    kind: 'SPECIALITY',
    sortOrder: 130,
    aliases: ['روماتيزم ومفاصل', 'روماتيزم', 'مناعة وروماتيزم'],
  },
  {
    key: 'surgery',
    nameAr: 'جراحة عامة',
    kind: 'SPECIALITY',
    sortOrder: 140,
    aliases: ['جراحة عامة', 'جراحة عامة وأورام ومناظير', 'جراحة أورام الثدي والغدد', 'جراحة'],
  },
  {
    key: 'urology',
    nameAr: 'مسالك بولية',
    kind: 'SPECIALITY',
    sortOrder: 150,
    aliases: ['مسالك بولية', 'جراحة مسالك بولية', 'ذكورة ومسالك'],
  },
  {
    key: 'chest',
    nameAr: 'صدر وحساسية',
    kind: 'SPECIALITY',
    sortOrder: 160,
    aliases: ['صدر', 'صدر وحساسية', 'حساسية ومناعة', 'أمراض الصدر'],
  },
  {
    key: 'endocrine',
    nameAr: 'غدد صماء وسكر',
    kind: 'SPECIALITY',
    sortOrder: 170,
    aliases: ['غدد صماء', 'غدد صماء وسكر', 'سكر', 'سكر وغدد'],
  },
  { key: 'nephro', nameAr: 'كلى', kind: 'SPECIALITY', sortOrder: 180, aliases: ['كلى', 'أمراض الكلى', 'كلى وضغط'] },
  { key: 'blood', nameAr: 'أمراض الدم', kind: 'SPECIALITY', sortOrder: 190, aliases: ['أمراض الدم', 'دم', 'أورام دم'] },
  { key: 'oncology', nameAr: 'أورام', kind: 'SPECIALITY', sortOrder: 200, aliases: ['أورام', 'علاج أورام', 'أورام وكيماوي'] },
  {
    key: 'vascular',
    nameAr: 'جراحة أوعية دموية',
    kind: 'SPECIALITY',
    sortOrder: 210,
    aliases: ['جراحة أوعية دموية', 'جراحة أوعية', 'دعامات وأوعية'],
  },
  {
    key: 'neurosurgery',
    nameAr: 'جراحة مخ وأعصاب',
    kind: 'SPECIALITY',
    sortOrder: 220,
    aliases: ['جراحة مخ وأعصاب', 'جراحة أعصاب', 'جراحة عمود فقري'],
  },
  { key: 'plastic', nameAr: 'جراحة تجميل', kind: 'SPECIALITY', sortOrder: 230, aliases: ['جراحة تجميل', 'تجميل', 'تجميل وليزر'] },
  {
    key: 'physio',
    nameAr: 'علاج طبيعي',
    kind: 'SPECIALITY',
    sortOrder: 240,
    aliases: ['علاج طبيعي', 'علاج طبيعي وتغذية علاجية', 'علاج طبيعي وإصابات ملاعب', 'تأهيل حركي'],
  },
  { key: 'nutrition', nameAr: 'تغذية علاجية', kind: 'SPECIALITY', sortOrder: 250, aliases: ['تغذية علاجية', 'تغذية', 'دايت وتغذية'] },
  {
    key: 'speech',
    nameAr: 'تخاطب وتنمية مهارات',
    kind: 'SPECIALITY',
    sortOrder: 260,
    aliases: ['تخاطب وتنمية مهارات', 'تخاطب', 'تنمية مهارات', 'صعوبات تعلم'],
  },
  { key: 'audiology', nameAr: 'سمع وتوازن', kind: 'SPECIALITY', sortOrder: 270, aliases: ['سمع', 'سمع وتوازن', 'قياس سمع'] },
  { key: 'family', nameAr: 'طب الأسرة', kind: 'SPECIALITY', sortOrder: 280, aliases: ['طب الأسرة', 'أسرة', 'وحدة صحية'] },
  { key: 'geriatrics', nameAr: 'طب المسنين', kind: 'SPECIALITY', sortOrder: 290, aliases: ['طب المسنين', 'مسنين', 'شيخوخة'] },
  { key: 'sports', nameAr: 'طب رياضي', kind: 'SPECIALITY', sortOrder: 300, aliases: ['طب رياضي', 'إصابات ملاعب', 'طب رياضي وتأهيل'] },
  {
    key: 'labs',
    nameAr: 'معامل التحاليل',
    kind: 'PLACE_TYPE',
    sortOrder: 400,
    aliases: ['معمل تحاليل', 'تحليل طبي/معمل تحاليل', 'تحاليل طبية', 'تحاليل', 'معامل', 'معامل تحاليل'],
  },
  {
    key: 'radiology',
    nameAr: 'الأشعة',
    kind: 'PLACE_TYPE',
    sortOrder: 410,
    aliases: ['أشعة', 'مركز أشعة', 'أشعة وتصوير طبي', 'أشعة مقطعية ورنين'],
  },
  { key: 'pharmacy', nameAr: 'صيدليات', kind: 'PLACE_TYPE', sortOrder: 420, aliases: ['صيدلية', 'صيدليات', 'صيدلية ومستلزمات طبية'] },
  { key: 'hospital', nameAr: 'مستشفيات', kind: 'PLACE_TYPE', sortOrder: 430, aliases: ['مستشفى', 'مستشفيات', 'مركز طبي'] },
  { key: 'optics', nameAr: 'نظارات وبصريات', kind: 'PLACE_TYPE', sortOrder: 440, aliases: ['نظارات وبصريات', 'بصريات', 'نظارات'] },
  { key: 'supplies', nameAr: 'مستلزمات طبية', kind: 'PLACE_TYPE', sortOrder: 450, aliases: ['مستلزمات طبية', 'أجهزة طبية'] },
  {
    key: 'homecare',
    nameAr: 'رعاية وتمريض منزلي',
    kind: 'PLACE_TYPE',
    sortOrder: 460,
    aliases: ['رعاية منزلية', 'تمريض منزلي', 'رعاية وتمريض منزلي', 'حضانات منزلية'],
  },
];

/** Labels that mean "nobody said", so they never become a speciality a patient can pick. */
const EMPTY_LABELS = new Set(['تخصص غير محدد', 'غير محدد', 'غير محدد التخصص', '']);

/**
 * The matcher, built from whatever list it is given: the seed above, or the rows the owner edited in the panel.
 *
 * A label written longer than the list knew, like «أطفال وحديثي ولادة» or «تحليل طبي/معمل تحاليل»: the longest speciality
 * whose name the label still carries wins, and only names long enough to mean something are tried, so «قلب» inside a
 * longer label never steals it from the speciality the label actually starts with.
 */
export function buildSpecialtyMatcher(groups: SpecialtyGroup[]): (specialtyAr: string) => SpecialtyGroup | null {
  const byAlias = new Map<string, SpecialtyGroup>();
  for (const group of groups) {
    byAlias.set(foldSpecialty(group.nameAr), group);
    for (const alias of group.aliases) byAlias.set(foldSpecialty(alias), group);
  }
  const byName = groups
    .map((g) => ({ group: g, folded: foldSpecialty(g.nameAr) }))
    .filter((x) => x.folded.length >= 4)
    .sort((a, b) => b.folded.length - a.folded.length);

  return (specialtyAr: string) => {
    const raw = (specialtyAr ?? '').trim();
    const folded = foldSpecialty(raw);
    if (EMPTY_LABELS.has(folded)) return null;
    const known = byAlias.get(folded);
    if (known) return known;
    const carried = byName.find((x) => folded.includes(x.folded));
    if (carried) return carried.group;
    // A label the list does not know is not a section: it means this place's speciality was never set to one of the
    // town's sections, and the honest answer is that it needs one rather than a section named after its own words.
    return null;
  };
}

/** The section a place's own label belongs to, against the seed list. An unknown label belongs to none. */
export const specialtyGroupOf = buildSpecialtyMatcher(SPECIALTY_GROUPS);

/** One row of the owner's list, as the duplicate check reads it. */
export type SpecialtyWords = { id: string; nameAr: string; aliases: string[] };

/**
 * The section that already answers to one of these words, if any does.
 *
 * The live site carried two sections for one thing: «أشعة», a speciality created by hand, and «الأشعة», the kind of place
 * whose words already included «أشعة». Both were offered to a patient, and the one with nothing in it read «مفيش
 * دلوقتي». The words are what a section is, so a second section claiming a word the first one already answers to is the
 * same section written twice: this is asked before a section is created or renamed, and the panel is told which section
 * already has the word instead of being given a duplicate.
 *
 * Folded the same way the matcher folds, so «انف واذن» and «أنف وأذن» are one word here too. A word the first section
 * has and this one wants belongs to whoever holds it; the caller passes the section being edited as `exceptId` so it
 * never clashes with itself.
 */
export function specialtyClaiming(
  rows: SpecialtyWords[],
  words: (string | null | undefined)[],
  exceptId?: string,
): { id: string; nameAr: string } | null {
  const wanted = new Set(
    words
      .map((word) => foldSpecialty((word ?? '').trim()))
      .filter(Boolean),
  );
  if (!wanted.size) return null;
  for (const row of rows) {
    if (row.id === exceptId) continue;
    const held = [row.nameAr, ...(row.aliases ?? [])].map((word) => foldSpecialty((word ?? '').trim()));
    if (held.some((word) => wanted.has(word))) return { id: row.id, nameAr: row.nameAr };
  }
  return null;
}
