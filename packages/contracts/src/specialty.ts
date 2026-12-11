/**
 * The specialties a patient actually asks for, in their words, and the local map that turns a complaint typed in
 * Egyptian Arabic into a suggestion. Both apps read this one file, so a tap on the web and a tap in the app land on
 * the same label. Nothing leaves the device and no service is called.
 */
export type Specialty = { label: string; keywords: string[] };

export const SPECIALTIES: Specialty[] = [
  { label: 'أسنان', keywords: ['اسنان', 'سنان', 'سن', 'ضرس', 'ضروس', 'لثه', 'لثة', 'حشو', 'خلع', 'تقويم', 'فم'] },
  { label: 'أطفال', keywords: ['طفل', 'اطفال', 'بيبي', 'رضيع', 'ابني', 'بنتي', 'تطعيم', 'حضانه'] },
  { label: 'نساء وتوليد', keywords: ['حمل', 'حامل', 'دوره', 'دورة', 'نساء', 'رحم', 'ولاده', 'تكيس', 'نفاس', 'دوره شهريه'] },
  { label: 'باطنة', keywords: ['بطن', 'معده', 'معدة', 'ضغط', 'سكر', 'قولون', 'حموضه', 'اسهال', 'امساك', 'كبد', 'كحه', 'تنفس', 'قلب', 'صدر', 'دوخه', 'تعب'] },
  { label: 'عيون', keywords: ['عين', 'عيني', 'عيون', 'نظر', 'نظاره', 'رؤيه', 'زغلله', 'دموع', 'حرقان في العين'] },
  { label: 'عظام', keywords: ['ضهر', 'ظهر', 'ركبه', 'ركبتي', 'عضم', 'عظام', 'كسر', 'غضروف', 'رقبه', 'كتف', 'خشونه', 'مفصل'] },
  { label: 'أنف وأذن', keywords: ['ودن', 'ودني', 'اذن', 'انف', 'زور', 'حلق', 'لوز', 'جيوب', 'شم', 'طنين'] },
  { label: 'جلدية', keywords: ['جلد', 'هرش', 'حبوب', 'بقع', 'شعر', 'تساقط', 'اكزيما', 'صدفيه', 'فطريات'] },
  { label: 'مسالك', keywords: ['بول', 'كلى', 'كلي', 'مسالك', 'حصوه', 'بروستاتا', 'حرقان في البول'] },
  { label: 'تحاليل', keywords: ['تحليل', 'تحاليل', 'معمل', 'دم', 'هرمونات', 'فيتامين', 'صوره دم'] },
  { label: 'أشعة', keywords: ['اشعه', 'أشعة', 'رنين', 'مقطعيه', 'سونار', 'ايكو', 'اكس راي', 'xray', 'موجات صوتيه'] },
];

/** The same normalisation the directory search uses: diacritics off, alef/ya/ta unified, spaces collapsed. */
export const normalise = (text: string) => text
  .toLowerCase()
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/ة/g, 'ه')
  .replace(/[^\p{L}\p{N}\s]/gu, ' ')
  .replace(/\s+/g, ' ')
  .trim();

/**
 * A suggestion, not a diagnosis: the patient's own words in Egyptian Arabic matched against a small local list.
 * Nothing leaves the device and no service is called. The screen always shows the guess as a guess they can change.
 */
export function suggestSpecialty(text: string): { label: string; matched: string } | null {
  const t = normalise(text);
  if (t.length < 2) return null;
  let best: { label: string; matched: string; score: number } | null = null;
  for (const s of SPECIALTIES) {
    for (const k of s.keywords) {
      const word = normalise(k);
      if (!word) continue;
      // A whole word counts more than a fragment, so "سن" inside "سنه" does not win over "سنان".
      const whole = new RegExp(`(^|\\s)${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`).test(t);
      const hit = whole ? 3 + word.length : t.includes(word) ? 1 + word.length : 0;
      if (hit && (!best || hit > best.score)) best = { label: s.label, matched: k, score: hit };
    }
  }
  return best ? { label: best.label, matched: best.matched } : null;
}
