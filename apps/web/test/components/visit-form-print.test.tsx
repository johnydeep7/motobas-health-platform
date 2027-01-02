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
      { id: 'f1-1', fieldKey: 'f1-1', labelAr: 'آخر دورة (LMP)', type: 'DATE', unitAr: null, options: [], helpAr: null, isRequired: false },
      {
        id: 'f1-2',
        fieldKey: 'f1-2',
        labelAr: 'أسابيع الحمل',
        type: 'DERIVED',
        unitAr: null,
        options: [],
        helpAr: null,
        isRequired: false,
        ruleKey: 'GESTATIONAL_AGE_FROM_LMP',
        sourceFieldKey: 'f1-1',
      },
      {
        id: 'f1-3',
        fieldKey: 'f1-3',
        labelAr: 'موعد الولادة المتوقع',
        type: 'DERIVED',
        unitAr: null,
        options: [],
        helpAr: null,
        isRequired: false,
        ruleKey: 'EDD_FROM_LMP',
        sourceFieldKey: 'f1-1',
      },
    ],
  },
  {
    id: 's2',
    titleAr: 'السونار',
    sectionKey: 'us',
    isRepeatable: false,
    fields: [
      {
        id: 'us-1',
        fieldKey: 'us-1',
        labelAr: 'قطر الرأس (BPD)',
        type: 'NUMBER',
        unitAr: 'مم',
        options: [],
        helpAr: null,
        isRequired: false,
      },
      {
        id: 'us-2',
        fieldKey: 'us-2',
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
      { id: 'v-1', fieldKey: 'v-1', labelAr: 'تاريخ الزيارة', type: 'DATE', unitAr: null, options: [], helpAr: null, isRequired: false },
      { id: 'v-2', fieldKey: 'v-2', labelAr: 'أسبوع الحمل', type: 'NUMBER', unitAr: 'أسبوع', options: [], helpAr: null, isRequired: false },
      { id: 'v-3', fieldKey: 'v-3', labelAr: 'ملاحظة الزيارة', type: 'TEXT', unitAr: null, options: [], helpAr: null, isRequired: false },
    ],
  },
];

// Field keys are unique across the whole form (`f{section}-{field}`), exactly as the panel writes them: two sections
// that both start at «f1» would read and overwrite each other's answers.
const answers = {
  'f1-1': '2026-01-01',
  visits: [
    { 'v-1': '2026-02-01', 'v-2': 8, 'v-3': 'متابعة أولى' },
    { 'v-1': '2026-03-01', 'v-2': 12, 'v-3': 'تحاليل' },
  ],
};

const ultrasoundAnswers = { 'f1-1': '2026-01-01', 'us-1': 62, 'us-2': 1450 };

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

/** A sheet with nothing but the fields a clinic writes by hand, so each shape prints the way it should. */
const plain: VisitSection[] = [
  {
    id: 'p1',
    titleAr: 'الفحص',
    sectionKey: 'p1',
    isRepeatable: false,
    fields: [
      { id: 'p-1', fieldKey: 'p-1', labelAr: 'الوزن', type: 'NUMBER', unitAr: 'كجم', options: [], helpAr: null, isRequired: false },
      { id: 'p-2', fieldKey: 'p-2', labelAr: 'حامل', type: 'BOOLEAN', unitAr: null, options: [], helpAr: null, isRequired: false },
      {
        id: 'p-3',
        fieldKey: 'p-3',
        labelAr: 'الأسنان',
        type: 'TOOTH_MAP',
        unitAr: null,
        options: ['سليم', 'تسوس'],
        helpAr: null,
        isRequired: false,
      },
    ],
  },
];

function renderSheet(sheet: VisitSection[], bag: Record<string, unknown>, visitDate: string | null = '2026-06-20T10:00:00.000Z') {
  const onClose = vi.fn();
  const view = render(
    <VisitFormPrint
      title="كارت الزيارة"
      doctorName="د. منى حسن"
      clinicName="عيادة د. منى حسن"
      specialtyName="باطنة"
      patientLabel="سارة م."
      visitDate={visitDate}
      sections={sheet}
      answers={bag}
      onClose={onClose}
    />,
  );
  return { ...view, onClose };
}

describe('the sheet the browser prints', () => {
  it('prints a dash for a field nobody answered, never a blank cell', () => {
    renderSheet(plain, {});
    expect(screen.getByText('الوزن').parentElement?.textContent).toContain('—');
    expect(screen.getByText('حامل').parentElement?.textContent).toContain('—');
  });

  it('prints a yes/no, a number with its unit and a tooth map as the clinic reads them', () => {
    renderSheet(plain, { 'p-1': 62, 'p-2': true, 'p-3': { 11: 'تسوس', 12: 'سليم' } });
    expect(screen.getByText('الوزن').parentElement?.textContent).toContain('62 كجم');
    expect(screen.getByText('حامل').parentElement?.textContent).toContain('نعم');
    expect(screen.getByText('الأسنان').parentElement?.textContent).toContain('11: تسوس');
    expect(screen.getByText('الأسنان').parentElement?.textContent).toContain('12: سليم');
  });

  it('prints «لا» for a no, and nothing but a dash for an empty tooth map', () => {
    renderSheet(plain, { 'p-2': false, 'p-3': {} });
    expect(screen.getByText('حامل').parentElement?.textContent).toContain('لا');
    expect(screen.getByText('الأسنان').parentElement?.textContent).toContain('—');
  });

  it('prints a dash for a visit with no date, instead of an empty header', () => {
    renderSheet(plain, {}, null);
    expect(screen.getByText('الزيارة:').parentElement?.textContent).toContain('—');
  });

  it('leaves the summary strip off a sheet that has nothing worked out on it', () => {
    const { container } = renderSheet(plain, {});
    expect(container.querySelector('.print-summary')).toBeNull();
  });

  it('closes when the doctor is done with it', () => {
    const { onClose } = renderSheet(plain, {});
    fireEvent.click(screen.getByRole('button', { name: 'إغلاق' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
