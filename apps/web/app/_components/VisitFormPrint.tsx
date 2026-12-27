'use client';

import { cairoDayKey, derivedValue } from '@motobas/contracts';
import type { VisitSection } from './VisitFormPanel';

/**
 * The paper a visit leaves with: one A4 sheet, printed by the browser itself.
 *
 * No PDF library, no service, nothing to pay for: `window.print()` and a `@media print` rule that hides the app and
 * leaves the sheet alone. The sheet is built from the same form the doctor filled, so a specialty the owner writes
 * tomorrow prints its own card without a line of code here.
 *
 * The pregnancy card is the same sheet with a summary on top: the due date and the gestational age, worked out from
 * the last period through the shared rule, and the last ultrasound beside them.
 */

type Answers = Record<string, unknown>;
const text = (value: unknown) => (value === null || value === undefined || value === '' ? '—' : String(value));

const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
function arabicDate(key: string): string {
  const [year, month, day] = key.split('-').map(Number);
  if (!year || !month || !day) return key;
  return `${day} ${MONTHS_AR[month - 1]} ${year}`;
}

/** The value of one field on this visit, with a derived one worked out the same way the screen shows it. */
function valueOf(field: VisitSection['fields'][number], bag: Answers, today: string): string {
  if (field.type === 'DERIVED') {
    const raw = field.ruleKey ? derivedValue(field.ruleKey, field.sourceFieldKey ? bag[field.sourceFieldKey] : undefined, today) : null;
    if (!raw) return '—';
    return field.ruleKey === 'EDD_FROM_LMP' ? arabicDate(raw) : raw;
  }
  const value = bag[field.fieldKey];
  if (field.type === 'BOOLEAN') return value === true ? 'نعم' : value === false ? 'لا' : '—';
  if (field.type === 'DATE' && typeof value === 'string') return arabicDate(value);
  if (field.type === 'TOOTH_MAP' && value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, string>);
    return entries.length ? entries.map(([tooth, state]) => `${tooth}: ${state}`).join('، ') : '—';
  }
  if (value === undefined || value === null || value === '') return '—';
  return field.unitAr ? `${value} ${field.unitAr}` : String(value);
}

export default function VisitFormPrint({
  title,
  doctorName,
  clinicName,
  specialtyName,
  patientLabel,
  visitDate,
  sections,
  answers,
  onClose,
}: {
  title: string;
  doctorName: string;
  clinicName: string;
  specialtyName: string;
  patientLabel: string;
  visitDate: string | null;
  sections: VisitSection[];
  answers: Answers;
  onClose: () => void;
}) {
  const today = cairoDayKey();
  const flat = sections.filter((section) => !section.isRepeatable);
  const lists = sections.filter((section) => section.isRepeatable);
  const derived = flat.flatMap((section) => section.fields).filter((field) => field.type === 'DERIVED');
  // The ultrasound the summary carries: the first section that has a BPD or an EFW field in it.
  const ultrasound = flat.find((section) => section.fields.some((f) => /BPD|EFW|نبض الجنين/.test(f.labelAr)));

  return (
    <div className="print-wrap" role="dialog" aria-label={title}>
      <div className="print-actions no-print">
        <button type="button" className="btn btn-brand btn-sm" onClick={() => window.print()}>
          اطبع
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
          إغلاق
        </button>
      </div>
      <article className="print-sheet" dir="rtl">
        <header className="print-head">
          <div>
            <h1>{title}</h1>
            <p className="print-sub">{specialtyName}</p>
          </div>
          <div className="print-meta">
            <p>
              <strong>الطبيب:</strong> {doctorName}
            </p>
            <p>
              <strong>العيادة:</strong> {clinicName}
            </p>
            <p>
              <strong>الزيارة:</strong> {visitDate ? arabicDate(visitDate.slice(0, 10)) : '—'}
            </p>
            <p>
              <strong>المريض:</strong> {patientLabel}
            </p>
          </div>
        </header>

        {derived.length > 0 && (
          <section className="print-summary">
            {derived.map((field) => (
              <div key={field.id} className="print-summary-cell">
                <span>{field.labelAr}</span>
                <strong>{valueOf(field, answers, today)}</strong>
              </div>
            ))}
          </section>
        )}

        {ultrasound && (
          <section className="print-block">
            <h2>{ultrasound.titleAr}</h2>
            <ul className="print-list">
              {ultrasound.fields.map((field) => (
                <li key={field.id}>
                  <span>{field.labelAr}</span>
                  <strong>{valueOf(field, answers, today)}</strong>
                </li>
              ))}
            </ul>
          </section>
        )}

        {flat
          .filter((section) => section.id !== ultrasound?.id)
          .map((section) => (
            <section className="print-block" key={section.id}>
              <h2>{section.titleAr}</h2>
              <ul className="print-list">
                {section.fields.map((field) => (
                  <li key={field.id}>
                    <span>{field.labelAr}</span>
                    <strong>{valueOf(field, answers, today)}</strong>
                  </li>
                ))}
              </ul>
            </section>
          ))}

        {lists.map((section) => {
          const rows = Array.isArray(answers[section.sectionKey]) ? (answers[section.sectionKey] as Answers[]) : [];
          if (!rows.length) return null;
          return (
            <section className="print-block" key={section.id}>
              <h2>{section.titleAr}</h2>
              <table className="print-table">
                <thead>
                  <tr>
                    <th>#</th>
                    {section.fields.map((field) => (
                      <th key={field.id}>{field.labelAr}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => (
                    <tr key={index}>
                      <td>{index + 1}</td>
                      {section.fields.map((field) => (
                        <td key={field.id}>{valueOf(field, row, today)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          );
        })}

        <footer className="print-foot">
          <span>ميعاد — من البيت للعيادة على ميعاد</span>
          <span>طُبع في {arabicDate(today)}</span>
        </footer>
      </article>
    </div>
  );
}
