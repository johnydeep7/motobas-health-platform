import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import VisitFormPrint from '../../app/_components/VisitFormPrint';
import type { VisitSection } from '../../app/_components/VisitFormPanel';

/**
 * «الكارت المطبوع»: one A4 sheet the browser prints itself. The test is about what lands on the paper — the due date
 * worked out from the last period, the last ultrasound with its units, and the pregnancy visits as a table — because
 * a card that prints the wrong week is worse than no card at all.
 */
const sections: VisitSection[] = [
  {
    id: 's1',
    titleAr: 'المتابعة',
    sectionKey: 's1',
    isRepeatable: false,
    fields: [
      { id: 'f1', fieldKey: 'f1', labelAr: 'آخر دورة (LMP)', type: 'DATE', unitAr: null, options: [], helpAr: null, isRequired: false },
      {
        id: 'f2',
        fieldKey: 'f2',
        labelAr: 'أسابيع الحمل',
        type: 'DERIVED',
        unitAr: null,
        options: [],
        helpAr: null,
        isRequired: false,
        ruleKey: 'GESTATIONAL_AGE_FROM_LMP',
        sourceFieldKey: 'f1',
      },
      {
        id: 'f3',
        fieldKey: 'f3',
        labelAr: 'موعد الولادة المتوقع',
        type: 'DERIVED',
        unitAr: null,
        options: [],
        helpAr: null,
        isRequired: false,
        ruleKey: 'EDD_FROM_LMP',
        sourceFieldKey: 'f1',
      },
    ],
  },
  {
    id: 's2',
    titleAr: 'السونار',
    sectionKey: 'us',
    isRepeatable: false,
    fields: [
      { id: 'u1', fieldKey: 'f1', labelAr: 'قطر الرأس (BPD)', type: 'NUMBER', unitAr: 'مم', options: [], helpAr: null, isRequired: false },
      {
        id: 'u2',
        fieldKey: 'f2',
        labelAr: 'الوزن التقديري للجنين (EFW)',
        type: 'NUMBER',
        unitAr: 'جرام',
        options: [],
        helpAr: null,
        isRequired: false,
      },
    ],
  },
  {
    id: 's3',
    titleAr: 'زيارات الحمل',
    sectionKey: 'visits',
    isRepeatable: true,
    fields: [
      { id: 'v1', fieldKey: 'f1', labelAr: 'تاريخ الزيارة', type: 'DATE', unitAr: null, options: [], helpAr: null, isRequired: false },
      { id: 'v2', fieldKey: 'f2', labelAr: 'أسبوع الحمل', type: 'NUMBER', unitAr: 'أسبوع', options: [], helpAr: null, isRequired: false },
      { id: 'v3', fieldKey: 'f3', labelAr: 'ملاحظة الزيارة', type: 'TEXT', unitAr: null, options: [], helpAr: null, isRequired: false },
    ],
  },
];

const answers = {
  f1: '2026-01-01',
  us: undefined,
  // The ultrasound section answers live under its fields' own keys on a non-repeating section.
  // (The panel writes them flat; the sheet reads them the same way.)
  ...{},
  visits: [
    { f1: '2026-02-01', f2: 8, f3: 'متابعة أولى' },
    { f1: '2026-03-01', f2: 12, f3: 'تحاليل' },
  ],
};

const ultrasoundAnswers = { f1: '2026-01-01', ...{ u1: 62, u2: 1450 } };

function renderCard(overrides: Partial<Record<string, unknown>> = {}) {
  return render(
    <VisitFormPrint
      title="كارت متابعة الحمل"
      doctorName="د. منى حسن"
      clinicName="عيادة د. منى حسن"
      specialtyName="نساء وتوليد"
      patientLabel="سارة م. · حجز BK-102"
      visitDate="2026-06-20T10:00:00.000Z"
      sections={sections}
      answers={{ ...answers, ...overrides }}
      onClose={() => {}}
    />,
  );
}

describe('the printed pregnancy card', () => {
  it('carries the doctor, the clinic and the patient on the sheet', () => {
    renderCard();
    expect(screen.getByRole('heading', { name: 'كارت متابعة الحمل' })).toBeInTheDocument();
    expect(screen.getByText('د. منى حسن')).toBeInTheDocument();
    expect(screen.getByText('عيادة د. منى حسن')).toBeInTheDocument();
    expect(screen.getByText('سارة م. · حجز BK-102')).toBeInTheDocument();
  });

  it('prints the due date and the gestational age worked out from the last period', () => {
    renderCard();
    expect(screen.getByText('8 أكتوبر 2026')).toBeInTheDocument();
    const ga = screen.getByText('أسابيع الحمل').parentElement;
    expect(ga?.textContent).toMatch(/أسبوع/);
  });

  it('prints the last ultrasound with its units', () => {
    renderCard(ultrasoundAnswers);
    expect(screen.getByText('62 مم')).toBeInTheDocument();
    expect(screen.getByText('1450 جرام')).toBeInTheDocument();
  });

  it('prints the pregnancy visits as a table, one row per visit', () => {
    renderCard();
    expect(screen.getByRole('columnheader', { name: 'تاريخ الزيارة' })).toBeInTheDocument();
    expect(screen.getByText('1 فبراير 2026')).toBeInTheDocument();
    expect(screen.getByText('1 مارس 2026')).toBeInTheDocument();
    expect(screen.getByText('متابعة أولى')).toBeInTheDocument();
  });

  it('prints through the browser, with no library and no service', () => {
    const print = vi.fn();
    vi.stubGlobal('print', print);
    renderCard();
    fireEvent.click(screen.getByRole('button', { name: 'اطبع' }));
    expect(print).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});
