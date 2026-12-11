/**
 * The specialties a patient asks for, in their own words, and the small local map that turns a complaint typed in
 * Egyptian Arabic into a suggestion. No service, no cost, nothing leaves the phone. The web app carries the same
 * map in apps/web/app/_lib/specialty-hint.ts; keep the two lists in step.
 */
export type Specialty = { label: string; keywords: string[] };

export const SPECIALTIES: Specialty[] = [
  { label: 'أسنان', keywords: ['اسنان', 'سنان', 'سن', 'ضرس', 'ضروس', 'لثه', 'لثة', 'حشو', 'خلع', 'تقويم', 'فم'] },
  { label: 'أطفال', keywords: ['طفل', 'اطفال', 'بيبي', 'رضيع', 'ابني', 'بنتي', 'تطعيم', 'حضانه'] },
  { label: 'نساء وتوليد', keywords: ['حمل', 'حامل', 'دوره', 'دورة', 'نساء', 'رحم', 'ولاده', 'تكيس', 'نفاس'] },
  { label: 'باطنة', keywords: ['بطن', 'معده', 'معدة', 'ضغط', 'سكر', 'قولون', 'حموضه', 'اسهال', 'امساك', 'كبد', 'كحه', 'تنفس', 'قلب', 'صدر', 'دوخه', 'تعب'] },
  { label: 'عيون', keywords: ['عين', 'عيني', 'عيون', 'نظر', 'نظاره', 'رؤيه', 'زغلله', 'دموع'] },
  { label: 'عظام', keywords: ['ضهر', 'ظهر', 'ركبه', 'ركبتي', 'عضم', 'عظام', 'كسر', 'غضروف', 'رقبه', 'كتف', 'خشونه', 'مفصل'] },
  { label: 'أنف وأذن', keywords: ['ودن', 'ودني', 'اذن', 'انف', 'زور', 'حلق', 'لوز', 'جيوب', 'شم', 'طنين'] },
  { label: 'جلدية', keywords: ['جلد', 'هرش', 'حبوب', 'بقع', 'شعر', 'تساقط', 'اكزيما', 'صدفيه', 'فطريات'] },
  { label: 'مسالك', keywords: ['بول', 'كلى', 'كلي', 'مسالك', 'حصوه', 'بروستاتا'] },
  { label: 'تحاليل', keywords: ['تحليل', 'تحاليل', 'معمل', 'دم', 'هرمونات', 'فيتامين'] },
  { label: 'أشعة', keywords: ['اشعه', 'أشعة', 'رنين', 'مقطعيه', 'سونار', 'ايكو', 'اكس راي', 'xray'] },
];

export const normalise = (text: string) => text
  .toLowerCase()
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/ة/g, 'ه')
  .replace(/[^\p{L}\p{N}\s]/gu, ' ')
  .replace(/\s+/g, ' ')
  .trim();

/** A suggestion the patient can ignore, never a diagnosis and never a locked choice. */
export function suggestSpecialty(text: string): { label: string; matched: string } | null {
  const t = normalise(text);
  if (t.length < 2) return null;
  let best: { label: string; matched: string; score: number } | null = null;
  for (const s of SPECIALTIES) {
    for (const k of s.keywords) {
      const word = normalise(k);
      if (!word) continue;
      const whole = new RegExp(`(^|\\s)${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`).test(t);
      const hit = whole ? 3 + word.length : t.includes(word) ? 1 + word.length : 0;
      if (hit && (!best || hit > best.score)) best = { label: s.label, matched: k, score: hit };
    }
  }
  return best ? { label: best.label, matched: best.matched } : null;
}
