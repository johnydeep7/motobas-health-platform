'use client';

import { useState } from 'react';
import { cairoDayKey, derivedValue } from '@motobas/contracts';

/**
 * «نموذج التخصص»: the fields the owner wrote for this doctor's specialty, drawn on one visit.
 *
 * The screen knows nothing about paediatrics or obstetrics: it draws whatever sections and fields the API sent, in the
 * order the owner put them. A field's shape is one of seven — a number, a line of text, a choice, a yes/no, a date, a
 * tooth map, or a value worked out from another field — and every label, unit and choice is his, so a specialty he
 * adds tomorrow works without a deploy.
 *
 * Two shapes carry the obstetrics card: a derived field (the due date and the gestational age, read from the last
 * period through the shared rule in `@motobas/contracts`), and a repeating section (the visits of the pregnancy, one
 * row per twin), which stores a list under the section's own key instead of a single set of answers.
 */

export type VisitField = {
  id: string;
  fieldKey: string;
  labelAr: string;
  type: 'NUMBER' | 'TEXT' | 'SELECT' | 'BOOLEAN' | 'DATE' | 'TOOTH_MAP' | 'DERIVED';
  unitAr: string | null;
  options: string[];
  helpAr: string | null;
  isRequired: boolean;
  /** DERIVED only: the rule, and the field it reads. */
  ruleKey?: string | null;
  sourceFieldKey?: string | null;
};
export type VisitSection = {
  id: string;
  titleAr: string;
  sectionKey: string;
  isRepeatable: boolean;
  fields: VisitField[];
};
export type VisitForm = { formId: string; specialty: { id: string; nameAr: string }; sections: VisitSection[] };

type Call = (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status: number; data: unknown }>;
type Answers = Record<string, unknown>;

/** The adult teeth in the international two-digit numbering, drawn the way a mouth is: upper right to upper left. */
const QUADRANTS: string[][] = [
  ['18', '17', '16', '15', '14', '13', '12', '11'],
  ['21', '22', '23', '24', '25', '26', '27', '28'],
  ['48', '47', '46', '45', '44', '43', '42', '41'],
  ['31', '32', '33', '34', '35', '36', '37', '38'],
];

const text = (value: unknown) => (value === null || value === undefined ? '' : String(value));

/** The Arabic date a derived due date is shown as: 2027-03-12 reads «12 مارس 2027». */
const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
function arabicDate(key: string): string {
  const [year, month, day] = key.split('-').map(Number);
  if (!year || !month || !day) return key;
  return `${day} ${MONTHS_AR[month - 1]} ${year}`;
}

export default function VisitFormPanel({
  form,
  bookingId,
  initialAnswers,
  call,
  onSaved,
}: {
  form: VisitForm;
  bookingId: string;
  initialAnswers: Answers | null;
  call: Call;
  onSaved?: () => void;
}) {
  const [answers, setAnswers] = useState<Answers>({ ...(initialAnswers ?? {}) });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  /** The state the next tooth tap applies. Empty means the tap clears the tooth. */
  const [toothState, setToothState] = useState('');
  const today = cairoDayKey();

  const set = (key: string, value: unknown) => setAnswers((prev) => ({ ...prev, [key]: value }));

  const rowsOf = (section: VisitSection): Answers[] => {
    const value = answers[section.sectionKey];
    return Array.isArray(value) ? (value as Answers[]) : [];
  };
  const setRows = (section: VisitSection, rows: Answers[]) => set(section.sectionKey, rows);
  const setRowValue = (section: VisitSection, index: number, key: string, value: unknown) => {
    const rows = rowsOf(section).map((row, at) => (at === index ? { ...row, [key]: value } : row));
    setRows(section, rows);
  };

  async function save() {
    setBusy(true);
    setErr('');
    setMsg('');
    const r = await call(`/me/doctor/bookings/${bookingId}/visit-form`, 'PUT', { answers });
    setBusy(false);
    if (!r.ok) {
      const data = r.data as { message?: string } | null;
      setErr(data?.message ? String(data.message) : 'مش اتحفظ. جرّب تاني.');
      return;
    }
    setMsg('اتحفظت بيانات الزيارة.');
    onSaved?.();
  }

  /** One field, drawn by its shape. A row of a repeating section passes its own answers as the bag it reads. */
  function field(f: VisitField, idPrefix: string, bag: Answers, onChange: (value: unknown) => void) {
    const id = `vf-${bookingId}-${idPrefix}-${f.fieldKey}`;
    if (f.type === 'DERIVED') {
      const source = f.sourceFieldKey ? bag[f.sourceFieldKey] : undefined;
      const raw = f.ruleKey ? derivedValue(f.ruleKey, source, today) : null;
      const shown = f.ruleKey === 'EDD_FROM_LMP' && raw ? arabicDate(raw) : raw;
      return (
        <p key={f.id} className="visit-form-derived" data-testid={`derived-${f.fieldKey}`}>
          <span className="field-label">{f.labelAr}</span> <strong>{shown ?? '—'}</strong>
          {f.helpAr ? <span className="note"> {f.helpAr}</span> : null}
        </p>
      );
    }
    if (f.type === 'TOOTH_MAP') {
      const map = (bag[f.fieldKey] as Record<string, string> | undefined) ?? {};
      const chosen = toothState || f.options[0] || '';
      return (
        <div key={f.id} className="visit-form-field">
          <span className="field-label">
            {f.labelAr}
            {f.isRequired ? ' *' : ''}
          </span>
          {f.helpAr && <p className="note">{f.helpAr}</p>}
          <div className="inline-actions" role="group" aria-label={`${f.labelAr}: الحالة`}>
            {f.options.map((option) => (
              <button
                key={option}
                type="button"
                className={`chip ${chosen === option ? 'soft' : ''}`}
                aria-pressed={chosen === option}
                onClick={() => setToothState(option)}
              >
                {option}
              </button>
            ))}
            <button type="button" className={`chip ${toothState === '' ? 'soft' : ''}`} onClick={() => setToothState('')}>
              مسح
            </button>
          </div>
          <div className="tooth-map" role="group" aria-label={f.labelAr}>
            {QUADRANTS.map((row, rowIndex) => (
              <div className="tooth-row" key={rowIndex}>
                {row.map((tooth) => {
                  const state = map[tooth];
                  return (
                    <button
                      key={tooth}
                      type="button"
                      className={`tooth${state ? ' tooth-set' : ''}`}
                      aria-label={`سن ${tooth}${state ? `: ${state}` : ''}`}
                      title={state ?? 'لسه متسجلش'}
                      onClick={() => {
                        const next = { ...map };
                        if (toothState) next[tooth] = toothState;
                        else delete next[tooth];
                        onChange(next);
                      }}
                    >
                      <span className="tooth-code">{tooth}</span>
                      {state && <span className="tooth-state">{state}</span>}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      );
    }
    if (f.type === 'BOOLEAN') {
      return (
        <label key={f.id} className="field-inline" htmlFor={id}>
          <input id={id} type="checkbox" checked={bag[f.fieldKey] === true} onChange={(e) => onChange(e.target.checked)} />
          <span>{f.labelAr}</span>
        </label>
      );
    }
    if (f.type === 'SELECT') {
      return (
        <label key={f.id} className="field-inline" htmlFor={id}>
          <span>
            {f.labelAr}
            {f.isRequired ? ' *' : ''}
          </span>
          <select id={id} value={text(bag[f.fieldKey])} onChange={(e) => onChange(e.target.value)}>
            <option value="">—</option>
            {f.options.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
      );
    }
    return (
      <label key={f.id} className="field-inline" htmlFor={id}>
        <span>
          {f.labelAr}
          {f.unitAr ? ` (${f.unitAr})` : ''}
          {f.isRequired ? ' *' : ''}
        </span>
        <input
          id={id}
          type={f.type === 'NUMBER' ? 'number' : f.type === 'DATE' ? 'date' : 'text'}
          inputMode={f.type === 'NUMBER' ? 'decimal' : undefined}
          maxLength={f.type === 'TEXT' ? 500 : undefined}
          value={text(bag[f.fieldKey])}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
    );
  }

  return (
    <div className="visit-form" data-testid="visit-form">
      <p className="note">
        نموذج زيارة {form.specialty.nameAr}: الحقول دي كتبها صاحب المنصة للتخصص، وبتتعدل من لوحة الإدارة من غير كود. اللي بتكتبه بيتحفظ على
        الزيارة دي لوحدها.
      </p>
      {form.sections.map((section) => {
        if (section.isRepeatable) {
          const rows = rowsOf(section);
          return (
            <section key={section.id} className="visit-form-section" data-testid={`repeat-${section.sectionKey}`}>
              <h3>
                {section.titleAr} <span className="chip soft">صفوف</span>
              </h3>
              {rows.map((row, index) => (
                <div key={`${section.sectionKey}-${index}`} className="visit-form-row">
                  <div className="result-meta" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>
                      {section.titleAr} — صف {index + 1}
                    </strong>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label={`احذف صف ${index + 1} من ${section.titleAr}`}
                      onClick={() =>
                        setRows(
                          section,
                          rows.filter((_, at) => at !== index),
                        )
                      }
                    >
                      احذف الصف
                    </button>
                  </div>
                  {section.fields.map((f) => field(f, `r${index}`, row, (value) => setRowValue(section, index, f.fieldKey, value)))}
                </div>
              ))}
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRows(section, [...rows, {}])}>
                ضيف صف في «{section.titleAr}»
              </button>
            </section>
          );
        }
        return (
          <section key={section.id} className="visit-form-section">
            <h3>{section.titleAr}</h3>
            {section.fields.map((f) => field(f, 'a', answers, (value) => set(f.fieldKey, value)))}
          </section>
        );
      })}
      <div className="inline-actions">
        <button type="button" className="btn btn-brand btn-sm" disabled={busy} onClick={() => void save()}>
          حفظ بيانات الزيارة
        </button>
      </div>
      {msg && <p className="manage-message">{msg}</p>}
      {err && <p className="form-error">{err}</p>}
    </div>
  );
}
