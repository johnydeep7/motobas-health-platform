'use client';

import { useState } from 'react';

/**
 * «نموذج التخصص»: the fields the owner wrote for this doctor's specialty, drawn on one visit.
 *
 * The screen knows nothing about paediatrics or dentistry: it draws whatever sections and fields the API sent, in the
 * order the owner put them. A field's shape is one of six — a number, a line of text, a choice, a yes/no, a date, or a
 * tooth map — and every label, unit and choice is his, so a specialty he adds tomorrow works without a deploy.
 *
 * A tooth map is the one shape with a picture: the adult teeth in four quadrants, a state picked at the top and applied
 * by tapping a tooth, which is how a dentist actually says it.
 */

export type VisitField = {
  id: string;
  fieldKey: string;
  labelAr: string;
  type: 'NUMBER' | 'TEXT' | 'SELECT' | 'BOOLEAN' | 'DATE' | 'TOOTH_MAP';
  unitAr: string | null;
  options: string[];
  helpAr: string | null;
  isRequired: boolean;
};
export type VisitSection = { id: string; titleAr: string; fields: VisitField[] };
export type VisitForm = { formId: string; specialty: { id: string; nameAr: string }; sections: VisitSection[] };

type Call = (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status: number; data: unknown }>;

/** The adult teeth in the international two-digit numbering, drawn the way a mouth is: upper right to upper left. */
const QUADRANTS: string[][] = [
  ['18', '17', '16', '15', '14', '13', '12', '11'],
  ['21', '22', '23', '24', '25', '26', '27', '28'],
  ['48', '47', '46', '45', '44', '43', '42', '41'],
  ['31', '32', '33', '34', '35', '36', '37', '38'],
];

const text = (value: unknown) => (value === null || value === undefined ? '' : String(value));

export default function VisitFormPanel({
  form,
  bookingId,
  initialAnswers,
  call,
  onSaved,
}: {
  form: VisitForm;
  bookingId: string;
  initialAnswers: Record<string, unknown> | null;
  call: Call;
  onSaved?: () => void;
}) {
  const [answers, setAnswers] = useState<Record<string, unknown>>({ ...(initialAnswers ?? {}) });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  /** The state the next tooth tap applies. Empty means the tap clears the tooth. */
  const [toothState, setToothState] = useState('');

  const set = (key: string, value: unknown) => setAnswers((prev) => ({ ...prev, [key]: value }));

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

  return (
    <div className="visit-form" data-testid="visit-form">
      <p className="note">
        نموذج زيارة {form.specialty.nameAr}: الحقول دي كتبها صاحب المنصة للتخصص، وبتتعدل من لوحة الإدارة من غير كود. اللي بتكتبه بيتحفظ على
        الزيارة دي لوحدها.
      </p>
      {form.sections.map((section) => (
        <section key={section.id} className="visit-form-section">
          <h3>{section.titleAr}</h3>
          {section.fields.map((field) => {
            const id = `vf-${bookingId}-${field.fieldKey}`;
            if (field.type === 'TOOTH_MAP') {
              const map = (answers[field.fieldKey] as Record<string, string> | undefined) ?? {};
              const chosen = toothState || field.options[0] || '';
              return (
                <div key={field.id} className="visit-form-field">
                  <span className="field-label">
                    {field.labelAr}
                    {field.isRequired ? ' *' : ''}
                  </span>
                  {field.helpAr && <p className="note">{field.helpAr}</p>}
                  <div className="inline-actions" role="group" aria-label={`${field.labelAr}: الحالة`}>
                    {field.options.map((option) => (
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
                  <div className="tooth-map" role="group" aria-label={field.labelAr}>
                    {QUADRANTS.map((row, rowIndex) => (
                      <div className="tooth-row" key={rowIndex}>
                        {row.map((tooth) => {
                          const state = map[tooth];
                          const next = { ...map };
                          return (
                            <button
                              key={tooth}
                              type="button"
                              className={`tooth${state ? ' tooth-set' : ''}`}
                              aria-label={`سن ${tooth}${state ? `: ${state}` : ''}`}
                              title={state ?? 'لسه متسجلش'}
                              onClick={() => {
                                if (toothState) next[tooth] = toothState;
                                else delete next[tooth];
                                set(field.fieldKey, next);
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
            if (field.type === 'BOOLEAN') {
              return (
                <label key={field.id} className="field-inline" htmlFor={id}>
                  <input
                    id={id}
                    type="checkbox"
                    checked={answers[field.fieldKey] === true}
                    onChange={(e) => set(field.fieldKey, e.target.checked)}
                  />
                  <span>{field.labelAr}</span>
                </label>
              );
            }
            if (field.type === 'SELECT') {
              return (
                <label key={field.id} className="field-inline" htmlFor={id}>
                  <span>
                    {field.labelAr}
                    {field.isRequired ? ' *' : ''}
                  </span>
                  <select id={id} value={text(answers[field.fieldKey])} onChange={(e) => set(field.fieldKey, e.target.value)}>
                    <option value="">—</option>
                    {field.options.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </label>
              );
            }
            return (
              <label key={field.id} className="field-inline" htmlFor={id}>
                <span>
                  {field.labelAr}
                  {field.unitAr ? ` (${field.unitAr})` : ''}
                  {field.isRequired ? ' *' : ''}
                </span>
                <input
                  id={id}
                  type={field.type === 'NUMBER' ? 'number' : field.type === 'DATE' ? 'date' : 'text'}
                  inputMode={field.type === 'NUMBER' ? 'decimal' : undefined}
                  maxLength={field.type === 'TEXT' ? 500 : undefined}
                  value={text(answers[field.fieldKey])}
                  onChange={(e) => set(field.fieldKey, e.target.value)}
                />
              </label>
            );
          })}
        </section>
      ))}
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
