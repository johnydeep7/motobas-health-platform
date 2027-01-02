'use client';

import { useEffect, useState } from 'react';

/**
 * «الملف الطبي»: one form, drawn twice — editable on the patient's own page, read-only on a doctor's visit.
 *
 * The questions come from the API, never from this file: the owner writes them in the panel, so a field he adds is on
 * this screen without a deploy and a field he hides is not drawn at all. Nothing here is required, and an empty file
 * says so plainly instead of looking broken.
 */
export type MedicalField = {
  key: string;
  labelAr: string;
  /** TEXT, LONG_TEXT, SELECT or DATE. The server checks the value again; this only picks the box. */
  fieldType: string;
  options: string[];
  helpAr: string | null;
};

export type MedicalRecord = {
  fields: MedicalField[];
  values: Record<string, string>;
  filled?: number;
  updatedAt?: string | null;
  patientName?: string | null;
};

const typeOf = (field: MedicalField) => (['TEXT', 'LONG_TEXT', 'SELECT', 'DATE'].includes(field.fieldType) ? field.fieldType : 'TEXT');

/** What a stored answer looks like when it is not one of the choices any more: shown, and never silently dropped. */
const withStoredChoice = (field: MedicalField, value: string) =>
  value && !field.options.includes(value) ? [...field.options, value] : field.options;

export default function MedicalRecordPanel({
  fields,
  values,
  editable = false,
  onSave,
  emptyText = 'المريض لسه ما كتبش حاجة في ملفه الطبي.',
  busyLabel = 'جاري الحفظ...',
  saveLabel = 'حفظ الملف الطبي',
}: {
  fields: MedicalField[];
  values: Record<string, string>;
  editable?: boolean;
  /** Saves the whole file and answers the line to show: a message, or null when it went through. */
  onSave?: (values: Record<string, string>) => Promise<string | null>;
  emptyText?: string;
  busyLabel?: string;
  saveLabel?: string;
}) {
  const [draft, setDraft] = useState<Record<string, string>>(values ?? {});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  // A save answers with the file as the server stored it, so the form follows that answer instead of its own guess.
  useEffect(() => setDraft(values ?? {}), [values]);

  // The questions come from the API, so a body that is not the shape this screen expects draws an empty file instead of
  // taking the whole page down with it: a patient's file must never be a blank screen because a read came back thin.
  const questions = Array.isArray(fields) ? fields : [];
  const answers = values ?? {};

  if (questions.length === 0) {
    return <p className="note">مفيش أسئلة في الملف الطبي دلوقتي.</p>;
  }

  const filled = questions.filter((field) => (answers[field.key] ?? '').trim() !== '');

  if (!editable) {
    if (filled.length === 0) return <p className="note">{emptyText}</p>;
    return (
      <dl className="medical-record" data-medical-record>
        {filled.map((field) => (
          <div key={field.key} className="medical-record-row">
            <dt>{field.labelAr}</dt>
            <dd dir={typeOf(field) === 'DATE' ? 'ltr' : undefined}>{answers[field.key]}</dd>
          </div>
        ))}
      </dl>
    );
  }

  const set = (key: string, value: string) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setMsg('');
    setErr('');
  };

  async function save() {
    if (!onSave) return;
    setBusy(true);
    setErr('');
    setMsg('');
    const problem = await onSave(draft);
    setBusy(false);
    if (problem) setErr(problem);
    else setMsg('اتحفظ الملف. الدكتور اللي بتزوره بيشوفه من شاشة الزيارة.');
  }

  return (
    <div className="medical-record-form" data-medical-record-form>
      {questions.map((field) => {
        const type = typeOf(field);
        const id = `medical-${field.key}`;
        const value = draft[field.key] ?? '';
        return (
          <div key={field.key} className="medical-field">
            <label className="field-label" htmlFor={id}>
              {field.labelAr}
            </label>
            {type === 'LONG_TEXT' ? (
              <textarea
                id={id}
                className="field-area"
                rows={3}
                maxLength={1000}
                value={value}
                onChange={(e) => set(field.key, e.target.value)}
                aria-describedby={field.helpAr ? `${id}-help` : undefined}
              />
            ) : type === 'SELECT' ? (
              <select id={id} className="field-inline" value={value} onChange={(e) => set(field.key, e.target.value)}>
                <option value="">مش مكتوب</option>
                {withStoredChoice(field, value).map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id={id}
                className="field-inline"
                dir={type === 'DATE' ? 'ltr' : undefined}
                type={type === 'DATE' ? 'date' : 'text'}
                maxLength={type === 'DATE' ? undefined : 200}
                value={value}
                onChange={(e) => set(field.key, e.target.value)}
                aria-describedby={field.helpAr ? `${id}-help` : undefined}
              />
            )}
            {field.helpAr && (
              <p className="note" id={`${id}-help`}>
                {field.helpAr}
              </p>
            )}
          </div>
        );
      })}
      <div className="inline-actions">
        <button type="button" className="btn btn-brand btn-sm" disabled={busy} onClick={() => void save()}>
          {busy ? busyLabel : saveLabel}
        </button>
      </div>
      {err && (
        <p className="manage-message" role="alert">
          {err}
        </p>
      )}
      {msg && (
        <p className="manage-message" role="status">
          {msg}
        </p>
      )}
      <p className="note">
        الملف ده إنت اللي بتكتبه، ومفيش حقل إجباري. الدكتور بيشوفه من شاشة الزيارة لما يكون عنده حجز ليك ورقمك يكون اتأكد من عيادة،
        والاستقبال ما بيشوفش أي تفاصيل طبية.
      </p>
    </div>
  );
}
