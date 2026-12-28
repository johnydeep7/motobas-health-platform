import { describe, expect, it } from 'vitest';
// The source, not the built package: this suite is what tells the scan those lines are exercised, and a test that reads
// the compiled copy leaves the file it came from looking untested.
import { SITE_TEXT_DEFAULTS } from '../../../../packages/contracts/src/texts';
import { renderTextTemplate } from '../../../../packages/contracts/src/text-template';
import { seoTextTemplates, specialtyCopy, specialtyVillageCopy, type SpecialtyFacts } from '../../app/_lib/seo-pages';

/**
 * «النصوص» now carries the sentences these pages repeat, with holes the page fills from its own data.
 *
 * The first block is the one that matters for Google: with the shipped sentences, every page must read exactly the
 * words below. A single changed character here changes 200+ pages' titles and descriptions at once, so this suite is
 * the lock on those words: the sentences were revised on 28 December 2026 (the title now carries «أرقام ومواعيد وحجز»
 * and the description says «والحجز من غير حساب»), and the expectations below are the revised ones.
 */
const shipped = seoTextTemplates(SITE_TEXT_DEFAULTS);

const dentistry = { key: 'dentistry', nameAr: 'أسنان', count: 3, kind: 'SPECIALITY' as const };
const pharmacy = { key: 'pharmacy', nameAr: 'صيدليات', count: 5, kind: 'PLACE_TYPE' as const };

const factsOf = (
  group: { key: string; nameAr: string; count: number; kind: 'SPECIALITY' | 'PLACE_TYPE' },
  count: number,
  villages: Array<{ nameAr: string; count: number }>,
  nextSlotLabel: string | null,
): SpecialtyFacts => ({ group: { ...group, count }, count, villages, nextSlotLabel });

const fullWithVillages = factsOf(
  dentistry,
  3,
  [
    { nameAr: 'مطوبس', count: 2 },
    { nameAr: 'برمبال', count: 1 },
  ],
  'النهاردة ٦:٣٠ م',
);

describe('the pages read the same words as before, from the table instead of the code', () => {
  it('a specialty page with places, villages and an appointment', () => {
    expect(specialtyCopy(fullWithVillages, undefined, shipped)).toEqual({
      title: 'دكاترة أسنان في مطوبس وقُراها · أرقام ومواعيد وحجز',
      description:
        '3 أماكن أسنان في مطوبس وقُراها، في 2 قرية، عناوين وتليفونات ومواعيد عمل، والحجز من غير حساب، وأقرب ميعاد متاح النهاردة ٦:٣٠ م.',
      keywords: 'أسنان مطوبس، دكاترة أسنان في مطوبس، عيادات أسنان مطوبس، أسنان كفر الشيخ، حجز أسنان مطوبس، أسنان برمبال',
      heading: 'دكاترة أسنان في مطوبس وقُراها',
      intro:
        '3 أماكن في تخصص أسنان داخل مطوبس وقُراها، موزّعين على 2 قرية. كل مكان هنا بعنوانه وتليفونه ومواعيد عمله، ولو بيستقبل حجز أونلاين بتشوف أقرب ميعاد فاضي وتحجز من غير حساب. أقرب ميعاد متاح للحجز: النهاردة ٦:٣٠ م.',
      isIndexable: true,
    });
  });

  it('a specialty page with one place and no appointment to name', () => {
    const facts = factsOf(dentistry, 1, [{ nameAr: 'مطوبس', count: 1 }], null);
    expect(specialtyCopy(facts, undefined, shipped)).toEqual({
      title: 'دكاترة أسنان في مطوبس وقُراها · أرقام ومواعيد وحجز',
      description: '1 مكان أسنان في مطوبس وقُراها، في 1 قرية، عناوين وتليفونات ومواعيد عمل، والحجز من غير حساب.',
      keywords: 'أسنان مطوبس، دكاترة أسنان في مطوبس، عيادات أسنان مطوبس، أسنان كفر الشيخ، حجز أسنان مطوبس',
      heading: 'دكاترة أسنان في مطوبس وقُراها',
      intro:
        '1 مكان في تخصص أسنان داخل مطوبس وقُراها، موزّعين على 1 قرية. كل مكان هنا بعنوانه وتليفونه ومواعيد عمله، ولو بيستقبل حجز أونلاين بتشوف أقرب ميعاد فاضي وتحجز من غير حساب.',
      isIndexable: true,
    });
  });

  it('a kind of place rather than a specialty', () => {
    const facts = factsOf(
      pharmacy,
      5,
      [
        { nameAr: 'مطوبس', count: 3 },
        { nameAr: 'برمبال', count: 1 },
        { nameAr: 'إبشان', count: 1 },
      ],
      null,
    );
    expect(specialtyCopy(facts, undefined, shipped)).toEqual({
      title: 'صيدليات في مطوبس وقُراها · أرقام ومواعيد وحجز',
      description: '5 أماكن صيدليات في مطوبس وقُراها، في 3 قرى، عناوين وتليفونات ومواعيد عمل، والحجز من غير حساب.',
      keywords:
        'صيدليات مطوبس، دكاترة صيدليات في مطوبس، عيادات صيدليات مطوبس، صيدليات كفر الشيخ، حجز صيدليات مطوبس، صيدليات برمبال، صيدليات إبشان',
      heading: 'صيدليات في مطوبس وقُراها',
      intro:
        '5 أماكن في نوع صيدليات داخل مطوبس وقُراها، موزّعين على 3 قرى. كل مكان هنا بعنوانه وتليفونه ومواعيد عمله، ولو بيستقبل حجز أونلاين بتشوف أقرب ميعاد فاضي وتحجز من غير حساب.',
      isIndexable: true,
    });
  });

  it('a specialty nobody is listed in yet', () => {
    const facts = factsOf(dentistry, 0, [], null);
    expect(specialtyCopy(facts, undefined, shipped)).toEqual({
      title: 'دكاترة أسنان في مطوبس وقُراها',
      description:
        'مفيش أسنان مسجّلين في مطوبس وقُراها لحد دلوقتي. شوف التخصصات اللي فيها أماكن على ميعاد، أو سجّل مكانك لو صاحب عيادة أو صيدلية أو معمل.',
      keywords: 'أسنان مطوبس، دكاترة أسنان في مطوبس، عيادات أسنان مطوبس، أسنان كفر الشيخ، حجز أسنان مطوبس',
      heading: 'دكاترة أسنان في مطوبس وقُراها',
      intro:
        'لسه مفيش تخصص أسنان مسجّل في دليل مطوبس. الصفحة موجودة عشان تفضل جزء من الدليل، وأول ما يتضاف مكان في أسنان هيظهر هنا بنفس اللحظة.',
      isIndexable: false,
    });
  });

  it('a specialty inside one village', () => {
    const facts = factsOf(dentistry, 2, [{ nameAr: 'مطوبس', count: 2 }], 'بكرة ١٠:٠٠ ص');
    expect(specialtyVillageCopy(facts, 'مطوبس', undefined, shipped)).toEqual({
      title: 'دكاترة أسنان في مطوبس · أرقام ومواعيد وحجز',
      description: '2 مكان أسنان في مطوبس، عناوين وتليفونات ومواعيد عمل، والحجز من غير حساب، وأقرب ميعاد متاح بكرة ١٠:٠٠ ص.',
      keywords: 'أسنان مطوبس، دكاترة أسنان في مطوبس، عيادات أسنان مطوبس، أسنان كفر الشيخ، حجز أسنان مطوبس',
      heading: 'دكاترة أسنان في مطوبس',
      intro:
        '2 مكان في تخصص أسنان داخل مطوبس وقُراها. كل مكان هنا بعنوانه وتليفونه ومواعيد عمله، ولو بيستقبل حجز أونلاين بتشوف أقرب ميعاد فاضي وتحجز من غير حساب. أقرب ميعاد متاح للحجز: بكرة ١٠:٠٠ ص.',
      isIndexable: true,
    });
  });

  it('reads the same with no table at all: the code default is the same sentence', () => {
    expect(specialtyCopy(fullWithVillages)).toEqual(specialtyCopy(fullWithVillages, undefined, shipped));
  });
});

describe('the owner changes the sentence once, and every page follows', () => {
  it('uses his title, filled with this page’s specialty', () => {
    const mine = { ...shipped, title: '{subject} — دليل مطوبس الطبي' };
    expect(specialtyCopy(fullWithVillages, undefined, mine).title).toBe('دكاترة أسنان — دليل مطوبس الطبي');
  });

  it('uses his village title with the village name', () => {
    const facts = factsOf(dentistry, 2, [], null);
    const mine = { ...shipped, villageTitle: 'أسنان في {village} | ميعاد' };
    expect(specialtyVillageCopy(facts, 'برمبال', undefined, mine).title).toBe('أسنان في برمبال | ميعاد');
  });

  it('keeps his keywords and still adds the villages that hold a place', () => {
    const mine = { ...shipped, keywords: 'أسنان مطوبس، دكاترة أسنان' };
    expect(specialtyCopy(fullWithVillages, undefined, mine).keywords).toBe('أسنان مطوبس، دكاترة أسنان، أسنان برمبال');
  });

  it('lets a per-page edit win over the shared sentence', () => {
    const mine = { ...shipped, title: 'عنوان عام' };
    expect(specialtyCopy(fullWithVillages, { titleAr: 'عنوان الصفحة دي' }, mine).title).toBe('عنوان الصفحة دي');
  });

  it('falls back to the code sentence for a field he left blank', () => {
    const mine = { ...shipped, title: '   ' };
    // The code sentence is the same one the table ships, tail and all: a blank field must not quietly say less.
    expect(specialtyCopy(fullWithVillages, undefined, mine).title).toBe('دكاترة أسنان في مطوبس وقُراها · أرقام ومواعيد وحجز');
  });
});

describe('renderTextTemplate', () => {
  it('fills a hole with the value the page has', () => {
    expect(renderTextTemplate('{count} {places} في {place}', { count: 3, places: 'أماكن', place: 'مطوبس' })).toBe('3 أماكن في مطوبس');
  });

  it('drops a hole the page cannot fill instead of showing it to a patient', () => {
    expect(renderTextTemplate('عنوان{unknownPart}', {})).toBe('عنوان');
    expect(renderTextTemplate('عنوان{unknownPart}', { unknownPart: '   ' })).toBe('عنوان');
  });

  it('tidies the spacing a dropped hole leaves behind', () => {
    expect(renderTextTemplate('أسنان{part}، مطوبس', {})).toBe('أسنان، مطوبس');
  });

  it('answers empty for a template nobody wrote', () => {
    expect(renderTextTemplate('', { count: 1 })).toBe('');
  });
});
