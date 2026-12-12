/**
 * The speciality layer over the directory.
 *
 * The places already carry a speciality as free text — «أسنان», «تحاليل طبية», «معمل تحاليل», «أطفال وحديثي الولادة»,
 * «نساء وتوليد وخصوبة». That is the taxonomy the data actually holds, so this file does not invent a new one: it maps
 * those labels onto the specialities a patient would look for, and keeps the place's own words for its page.
 *
 * Nothing here needs a database table. A label nobody has seen yet still works: it becomes its own group, with the
 * label the place was given.
 */

/** Arabic folding: the same normalisation the search uses, so «أنف وأذن» and «انف واذن» meet. */
export function foldSpecialty(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\s+/g, ' ')
    .trim();
}

/** A speciality a patient picks, with the labels that belong to it. */
export type SpecialtyGroup = { key: string; nameAr: string; aliases: string[] };

/**
 * The groups, written as the words the places actually use. Order is the order the index shows them in: the ones a
 * family looks for most first, then the rest.
 */
export const SPECIALTY_GROUPS: SpecialtyGroup[] = [
  { key: 'children', nameAr: 'أطفال', aliases: ['أطفال', 'أطفال وحديثي الولادة', 'أطفال وحديثي ولادة', 'جراحة أطفال', 'حديثي الولادة'] },
  { key: 'dental', nameAr: 'أسنان', aliases: ['أسنان', 'طب أسنان', 'تقويم أسنان'] },
  { key: 'internal', nameAr: 'باطنة', aliases: ['باطنة', 'باطنة وقلب وحالات حرجة', 'باطنة وجهاز هضمي وكبد ومناظير', 'ممارس عام', 'طب عام'] },
  { key: 'obgyn', nameAr: 'نساء وتوليد', aliases: ['نساء وتوليد', 'نساء وتوليد وخصوبة', 'نساء وتوليد وعقم وحقن مجهري'] },
  { key: 'ent', nameAr: 'أنف وأذن وحنجرة', aliases: ['أنف وأذن وحنجرة', 'أنف وأذن'] },
  { key: 'ortho', nameAr: 'عظام', aliases: ['عظام', 'جراحة عظام'] },
  { key: 'eyes', nameAr: 'عيون', aliases: ['عيون', 'رمد'] },
  { key: 'derma', nameAr: 'جلدية', aliases: ['جلدية', 'جلدية وتناسلية', 'جلدية وتجميل وليزر'] },
  { key: 'cardio', nameAr: 'قلب وأوعية', aliases: ['قلب وحالات حرجة', 'قلب وأوعية دموية', 'قلب'] },
  { key: 'neuro', nameAr: 'مخ وأعصاب', aliases: ['مخ وأعصاب', 'مخ وأعصاب وطب نفسي', 'طب نفسي'] },
  { key: 'rheuma', nameAr: 'روماتيزم ومفاصل', aliases: ['روماتيزم ومفاصل', 'روماتيزم'] },
  { key: 'surgery', nameAr: 'جراحة عامة', aliases: ['جراحة عامة', 'جراحة عامة وأورام ومناظير', 'جراحة أورام الثدي والغدد'] },
  { key: 'physio', nameAr: 'علاج طبيعي وتغذية', aliases: ['علاج طبيعي', 'علاج طبيعي وتغذية علاجية', 'تغذية علاجية'] },
  { key: 'speech', nameAr: 'تخاطب وتنمية مهارات', aliases: ['تخاطب وتنمية مهارات', 'تخاطب'] },
  { key: 'family', nameAr: 'طب الأسرة', aliases: ['طب الأسرة', 'وحدة صحية'] },
  { key: 'labs', nameAr: 'معامل التحاليل', aliases: ['معمل تحاليل', 'تحليل طبي/معمل تحاليل', 'تحاليل طبية', 'تحاليل', 'معامل'] },
  { key: 'radiology', nameAr: 'الأشعة', aliases: ['أشعة', 'مركز أشعة', 'أشعة وتصوير طبي'] },
  { key: 'pharmacy', nameAr: 'صيدليات', aliases: ['صيدلية', 'صيدليات'] },
  { key: 'hospital', nameAr: 'مستشفيات', aliases: ['مستشفى', 'مستشفيات'] },
  { key: 'optics', nameAr: 'نظارات وبصريات', aliases: ['نظارات وبصريات', 'بصريات'] },
  { key: 'supplies', nameAr: 'مستلزمات طبية', aliases: ['مستلزمات طبية'] },
];

const byAlias = new Map<string, SpecialtyGroup>();
for (const group of SPECIALTY_GROUPS) for (const alias of group.aliases) byAlias.set(foldSpecialty(alias), group);

/** Labels that mean "nobody said", so they never become a speciality a patient can pick. */
const EMPTY_LABELS = new Set(['تخصص غير محدد', 'غير محدد', 'غير محدد التخصص', '']);

/**
 * A label written longer than the list knew, like «أطفال وحديثي ولادة» or «تحليل طبي/معمل تحاليل»: the longest speciality
 * whose name the label still carries wins, and only names long enough to mean something are tried, so «قلب» inside a
 * longer label never steals it from the speciality the label actually starts with.
 */
const byName = SPECIALTY_GROUPS
  .map((g) => ({ group: g, folded: foldSpecialty(g.nameAr) }))
  .filter((x) => x.folded.length >= 4)
  .sort((a, b) => b.folded.length - a.folded.length);

/** The group a place's own label belongs to. An unknown label becomes its own group, named with its own words. */
export function specialtyGroupOf(specialtyAr: string): SpecialtyGroup | null {
  const raw = (specialtyAr ?? '').trim();
  const folded = foldSpecialty(raw);
  if (EMPTY_LABELS.has(folded)) return null;
  const known = byAlias.get(folded);
  if (known) return known;
  const carried = byName.find((x) => folded.includes(x.folded));
  if (carried) return carried.group;
  return { key: `other-${folded.replace(/[^\p{L}\p{N}]+/gu, '-')}`, nameAr: raw, aliases: [raw] };
}

/** The same groups keyed for a lookup by the key a page carries in its address. */
export const SPECIALTY_BY_KEY = new Map(SPECIALTY_GROUPS.map((g) => [g.key, g]));
