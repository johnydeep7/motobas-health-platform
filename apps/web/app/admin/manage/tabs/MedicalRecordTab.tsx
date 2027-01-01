'use client';

import { useCallback, useEffect, useState } from 'react';
import { DeleteBtn, api, errOf } from '../shared';
import type { Json } from '../types';

/**
 * «الملف الطبي»: the questions the patient answers about their own health.
 *
 * This tab is the whole form. He adds a question, renames it, changes its shape, moves it, hides it and deletes it, and
 * every one of those reaches the patient's page on the next load without a deploy. What the tab never shows is an
 * answer: it counts how many patients filled each question, which is what tells him whether a question is worth
 * keeping, and nothing more. Hiding a question keeps the answers already written under it; deleting it takes the
 * question away and leaves those answers in the table, unread, rather than destroying what a person wrote.
 */
type Field = {
  id: string;
  key: string;
  labelAr: string;
  fieldType: string;
  options: string[];
  helpAr: string | null;
  sortOrder: number;
  isActive: boolean;
  answered: number;
};
type Answer = { fields: Field[]; patients: number; fieldTypes: string[] };

const TYPE_AR: Record<string, string> = {
  TEXT: 'سطر قصير',
  LONG_TEXT: 'نص طويل',
  SELECT: 'اختيار من قائمة',
  DATE: 'تاريخ',
};

/** The choices he typed, however he separated them: Arabic comma, Latin comma or a new line. */
const splitOptions = (value: string) =>
  value
    .split(/[،,\n]/)
    .map((option) => option.trim())
    .filter(Boolean);

export function MedicalRecordTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [data, setData] = useState<Answer>({ fields: [], patients: 0, fieldTypes: [] });
  const [label, setLabel] = useState('');
  const [type, setType] = useState('TEXT');
  const [options, setOptions] = useState('');
  const [help, setHelp] = useState('');
  const [editing, setEditing] = useState('');
  const [draft, setDraft] = useState({ labelAr: '', helpAr: '', options: '' });

  const load = useCallback(async () => {
    const r = await api('/manage/medical-record');
    if (!r.ok) return;
    const body = r.data as Partial<Answer>;
    setData({
      fields: Array.isArray(body.fields) ? body.fields : [],
      patients: typeof body.patients === 'number' ? body.patients : 0,
      fieldTypes: Array.isArray(body.fieldTypes) ? body.fieldTypes : [],
    });
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const save = (ids: string[]) =>
    api('/manage/medical-record/fields/reorder', 'POST', { ids }).then((r) => {
      if (!r.ok) {
        setMsg(errOf(r.data as Json));
        return;
      }
      void load();
    });

  /** One step up or down: the whole list goes in its new order, so the patient's form is never half-reordered. */
  const move = (index: number, by: -1 | 1) => {
    const next = [...data.fields];
    const to = index + by;
    if (to < 0 || to >= next.length) return;
    [next[index], next[to]] = [next[to], next[index]];
    setData({ ...data, fields: next });
    void save(next.map((field) => field.id));
  };

  const startEdit = (field: Field) => {
    setEditing(field.id);
    setDraft({ labelAr: field.labelAr, helpAr: field.helpAr ?? '', options: field.options.join('، ') });
  };

  const add = async () => {
    const r = await api('/manage/medical-record/fields', 'POST', {
      labelAr: label.trim(),
      fieldType: type,
      ...(type === 'SELECT' ? { options: splitOptions(options) } : {}),
      helpAr: help.trim() || null,
    });
    if (!r.ok) {
      setMsg(errOf(r.data as Json));
      return;
    }
    setMsg('اتضاف الحقل.');
    setLabel('');
    setOptions('');
    setHelp('');
    setType('TEXT');
    void load();
  };

  return (
    <>
      <h2>إضافة حقل في الملف الطبي</h2>
      <div className="manage-panel" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'flex-start' }}>
        <input
          aria-label="اسم الحقل"
          placeholder="اسم الحقل، مثال: فصيلة الدم"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          style={{ padding: 8 }}
        />
        <select aria-label="نوع الحقل" value={type} onChange={(e) => setType(e.target.value)} style={{ padding: 8 }}>
          {Object.entries(TYPE_AR).map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
        {type === 'SELECT' && (
          <input
            aria-label="اختيارات القائمة"
            placeholder="الاختيارات بينهم فاصلة، مثال: A+، A-، O+"
            value={options}
            onChange={(e) => setOptions(e.target.value)}
            style={{ padding: 8, minWidth: 240 }}
          />
        )}
        <input
          aria-label="سطر توضيحي"
          placeholder="سطر توضيحي تحت الحقل (اختياري)"
          value={help}
          onChange={(e) => setHelp(e.target.value)}
          style={{ padding: 8, minWidth: 240 }}
        />
        <button type="button" className="admin-submit" onClick={() => void add()} disabled={label.trim().length < 2}>
          إضافة
        </button>
      </div>
      <p style={{ fontSize: 13, color: '#4a5b68' }}>
        المريض بيكتب الإجابات من صفحته، والدكتور بيشوفها من شاشة الزيارة بتاعته هو بس، ولما رقم المريض يكون اتأكد من عيادة قدامه. الاستقبال
        مالوش وصول للتفاصيل، وهنا إنت بتدير الأسئلة ومش بتشوف الإجابات: العدد اللي جنب كل حقل هو عدد المرضى اللي كتبوه. مفيش حقل إجباري.
      </p>
      <p className="note">{data.patients === 0 ? 'لسه مفيش مريض كتب في الملف الطبي.' : `${data.patients} مريض كتبوا في الملف الطبي.`}</p>
      <div className="results-list">
        {data.fields.map((field, index) => (
          <article className="result-card" key={field.id} style={field.isActive ? undefined : { opacity: 0.55 }}>
            <h2>
              {field.labelAr} {field.isActive ? '' : <span className="result-type">مخفي</span>}
              <span className="result-type">{TYPE_AR[field.fieldType] ?? field.fieldType}</span>
            </h2>
            <p className="note">
              اللي جاوبوا: {field.answered}
              {field.answered > 0 ? '، وهيفضلوا محفوظين لو رجعت السؤال.' : '.'}
            </p>
            {field.helpAr && <p className="note">{field.helpAr}</p>}
            {field.fieldType === 'SELECT' && field.options.length > 0 && <p className="note">{field.options.join(' · ')}</p>}
            {editing === field.id ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <input
                  aria-label={`اسم ${field.labelAr}`}
                  value={draft.labelAr}
                  onChange={(e) => setDraft({ ...draft, labelAr: e.target.value })}
                  style={{ padding: 8 }}
                />
                <input
                  aria-label={`توضيح ${field.labelAr}`}
                  value={draft.helpAr}
                  onChange={(e) => setDraft({ ...draft, helpAr: e.target.value })}
                  placeholder="سطر توضيحي (اختياري)"
                  style={{ padding: 8 }}
                />
                {field.fieldType === 'SELECT' && (
                  <input
                    aria-label={`اختيارات ${field.labelAr}`}
                    value={draft.options}
                    onChange={(e) => setDraft({ ...draft, options: e.target.value })}
                    style={{ padding: 8 }}
                  />
                )}
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    onClick={async () => {
                      const r = await api(`/manage/medical-record/fields/${field.id}`, 'PATCH', {
                        labelAr: draft.labelAr.trim(),
                        helpAr: draft.helpAr.trim() || null,
                        ...(field.fieldType === 'SELECT' ? { options: splitOptions(draft.options) } : {}),
                      });
                      if (!r.ok) {
                        setMsg(errOf(r.data as Json));
                        return;
                      }
                      setMsg('اتحفظ الحقل.');
                      setEditing('');
                      void load();
                    }}
                  >
                    حفظ
                  </button>
                  <button type="button" onClick={() => setEditing('')}>
                    إلغاء
                  </button>
                </div>
              </div>
            ) : (
              <div className="result-meta">
                <span style={{ display: 'inline-flex', gap: 4 }}>
                  <button type="button" aria-label={`رفع ${field.labelAr}`} disabled={index === 0} onClick={() => move(index, -1)}>
                    ↑
                  </button>
                  <button
                    type="button"
                    aria-label={`تنزيل ${field.labelAr}`}
                    disabled={index === data.fields.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    ↓
                  </button>
                </span>
                <button type="button" onClick={() => startEdit(field)}>
                  تعديل
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const r = await api(`/manage/medical-record/fields/${field.id}`, 'PATCH', { isActive: !field.isActive });
                    if (!r.ok) {
                      setMsg(errOf(r.data as Json));
                      return;
                    }
                    setMsg(field.isActive ? 'اتخفي الحقل، والإجابات اللي عليه محفوظة.' : 'رجع الحقل يظهر للمرضى.');
                    void load();
                  }}
                >
                  {field.isActive ? 'إخفاء' : 'إظهار'}
                </button>
                <DeleteBtn
                  name={field.labelAr}
                  small
                  onDelete={async (reason) => {
                    const r = await api(`/manage/medical-record/fields/${field.id}`, 'DELETE', { reason, confirmName: field.labelAr });
                    if (!r.ok) return errOf(r.data as Json);
                    const kept = (r.data as { keptAnswers?: number }).keptAnswers ?? 0;
                    setMsg(
                      kept > 0
                        ? `اتمسح الحقل. اللي جاوبوا: ${kept}، وإجاباتهم محفوظة ومش بتتعرض، وهترجع لو رجعت السؤال.`
                        : 'اتمسح الحقل، ومحدش كان جاوب عليه.',
                    );
                    void load();
                    return '';
                  }}
                />
              </div>
            )}
          </article>
        ))}
      </div>
    </>
  );
}
