/**
 * The sentences the panel writes with holes in them, and how a hole is filled.
 *
 * A collection page («دكاترة أسنان في مطوبس وقُراها») says the same sentence about every specialty, with the name, the
 * count and the nearest appointment changing. Keeping the sentence in the code means the owner cannot change its shape;
 * keeping a hundred finished sentences in the table means writing one per page. A template is the middle: one sentence
 * with named holes, edited once, and filled from the page's own data on every render.
 *
 * A hole is `{name}`. A name the page does not provide is removed rather than left visible, so a template the owner
 * edited can never put `{count}` in front of a patient or in a Google result.
 */
export type TextTemplateValues = Record<string, string | number | null | undefined>;

/** Fill a template's holes. A blank value counts as no value, and the leftover spacing is tidied. */
export function renderTextTemplate(template: string, values: TextTemplateValues): string {
  if (!template) return '';
  const filled = template.replace(/\{([a-zA-Z][a-zA-Z0-9]*)\}/g, (_whole, name: string) => {
    const value = values[name];
    if (value === null || value === undefined) return '';
    const text = typeof value === 'number' ? String(value) : value;
    // The value keeps its own leading space: a part like « وأقرب ميعاد …» sits after a full stop, and trimming it here
    // would glue the two sentences together. A value that is only spaces counts as no value at all.
    return text.trim() ? text : '';
  });
  return filled
    .replace(/\s+/g, ' ')
    .replace(/\s+([،.:؛])/g, '$1')
    .trim();
}

/** The holes a collection page fills, so the panel can list them beside the field he is editing. */
export const SEO_TEMPLATE_TOKENS: ReadonlyArray<{ token: string; labelAr: string }> = [
  { token: '{specialty}', labelAr: 'اسم التخصص أو نوع المكان' },
  { token: '{subject}', labelAr: 'الاسم بالصيغة اللي بنقول بيها (دكاترة أسنان، صيدليات)' },
  { token: '{kindWord}', labelAr: 'كلمة «تخصص» أو «نوع»' },
  { token: '{count}', labelAr: 'عدد الأماكن' },
  { token: '{places}', labelAr: 'كلمة «مكان» أو «أماكن» حسب العدد' },
  { token: '{place}', labelAr: '«مطوبس وقُراها» في صفحة التخصص، واسم القرية في صفحة القرية' },
  { token: '{village}', labelAr: 'اسم القرية' },
  { token: '{villagesPart}', labelAr: '«، موزّعين على ٢ قرية» أو فاضي' },
  { token: '{villagesInPart}', labelAr: '«، في ٢ قرية» أو فاضي' },
  { token: '{nextPart}', labelAr: '«، وأقرب ميعاد متاح …» أو فاضي' },
  { token: '{nextIntroPart}', labelAr: '« أقرب ميعاد متاح للحجز: ….» أو فاضي' },
  { token: '{governorate}', labelAr: 'اسم المحافظة' },
];
