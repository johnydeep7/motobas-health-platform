'use client';

import { useCallback, useEffect, useState } from 'react';
import { DERIVED_RULES, DERIVED_RULE_AR } from '@motobas/contracts';
import { DeleteBtn, EditBtn, api, errOf } from '../shared';
import type { Json } from '../types';

/**
 * «نماذج التخصصات»: the visit screen, specialty by specialty, written here and nowhere else.
 *
 * For each specialty the owner opens a form, starts it from a ready template (paediatrics, dentistry, and thirteen
 * more) or writes it empty, then adds sections and fields, renames them, moves them, hides them and deletes them. Two
 * switches decide whether a doctor sees it: the master switch in «مفاتيح الميزات», and the form's own switch here.
 *
 * Nothing in this screen is fixed in code. The six field shapes are code; every label, unit, choice and position is his.
 */

type FieldType = 'NUMBER' | 'TEXT' | 'SELECT' | 'BOOLEAN' | 'DATE' | 'TOOTH_MAP' | 'DERIVED';
type Field = {
  id: string;
  fieldKey: string;
  labelAr: string;
  type: FieldType;
  unitAr: string | null;
  options: string[];
  helpAr: string | null;
  isRequired: boolean;
  isActive: boolean;
  /** DERIVED only: the rule and the field it reads. */
  ruleKey?: string | null;
  sourceFieldKey?: string | null;
};
type Section = { id: string; titleAr: string; isActive: boolean; sectionKey: string; isRepeatable: boolean; fields: Field[] };
type Form = { id: string; specialtyId: string; isEnabled: boolean; sections: Section[] };
type Item = { specialtyId: string; nameAr: string; key: string; isActive: boolean; form: Form | null; templateKey: string | null };
type ListData = { masterOn: boolean; items: Item[]; templates: Array<{ key: string; nameAr: string; sections: number; fields: number }> };

const TYPE_AR: Record<FieldType, string> = {
  NUMBER: 'رقم',
  TEXT: 'نص',
  SELECT: 'اختيار من قائمة',
  BOOLEAN: 'نعم/لا',
  DATE: 'تاريخ',
  TOOTH_MAP: 'خريطة أسنان',
  DERIVED: 'محسوب (حساب تلقائي)',
};

/** A form the owner can start from a template, or one he wrote himself: the same rows either way. */
export function SpecialtyFormsTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [data, setData] = useState<ListData | null>(null);
  const [open, setOpen] = useState('');
  const [newSection, setNewSection] = useState('');
  const [fieldDraft, setFieldDraft] = useState<{
    sectionId: string;
    labelAr: string;
    type: FieldType;
    unitAr: string;
    options: string;
    ruleKey: string;
    sourceFieldKey: string;
  }>({ sectionId: '', labelAr: '', type: 'TEXT', unitAr: '', options: '', ruleKey: '', sourceFieldKey: '' });
  const emptyDraft = { sectionId: '', labelAr: '', type: 'TEXT' as FieldType, unitAr: '', options: '', ruleKey: '', sourceFieldKey: '' };

  const load = useCallback(async () => {
    const r = await api('/manage/specialty-forms');
    if (r.ok) setData(r.data as ListData);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const fail = (body: Json) => setMsg(errOf(body));

  async function call(path: string, method: string, body?: unknown) {
    const r = await api(path, method, body);
    if (!r.ok) {
      fail(r.data as Json);
      return false;
    }
    await load();
    return true;
  }

  async function applyTemplate(item: Item) {
    if (!item.templateKey) return;
    const ok = await call('/manage/specialty-forms/from-template', 'POST', {
      specialtyId: item.specialtyId,
      templateKey: item.templateKey,
    });
    if (ok) {
      setMsg(`اتعمل نموذج ${item.nameAr} من القالب، ومقفول لحد ما تفتحه.`);
      setOpen(item.specialtyId);
    }
  }

  async function createEmpty(item: Item) {
    const ok = await call('/manage/specialty-forms', 'POST', { specialtyId: item.specialtyId });
    if (ok) {
      setMsg(`اتعمل نموذج فاضي لـ${item.nameAr}. ضيف الأقسام والحقول.`);
      setOpen(item.specialtyId);
    }
  }

  async function moveSection(form: Form, index: number, by: -1 | 1) {
    const next = [...form.sections];
    const to = index + by;
    if (to < 0 || to >= next.length) return;
    [next[index], next[to]] = [next[to], next[index]];
    await call(`/manage/specialty-forms/${form.id}/sections/reorder`, 'POST', { ids: next.map((s) => s.id) });
  }

  async function moveField(section: Section, index: number, by: -1 | 1) {
    const next = [...section.fields];
    const to = index + by;
    if (to < 0 || to >= next.length) return;
    [next[index], next[to]] = [next[to], next[index]];
    await call(`/manage/specialty-forms/sections/${section.id}/fields/reorder`, 'POST', { ids: next.map((f) => f.id) });
  }

  if (!data) return <p className="manage-message">جاري التحميل…</p>;

  return (
    <>
      <h2>نماذج التخصصات</h2>
      <p className="note">
        لكل تخصص شاشة زيارة بحقولها. النموذج بيظهر للدكتور لما يكون <strong>المفتاح الرئيسي</strong> مفتوح في «مفاتيح الميزات» ويكون{' '}
        <strong>مفتاح التخصص نفسه</strong> مفتوح هنا. الحقول اللي بتشيلها أو تحذفها مش بتمسح بيانات زيارة اتكتبت.
      </p>
      <p className="manage-message">
        المفتاح الرئيسي: {data.masterOn ? 'مفتوح' : 'مقفول'} —{' '}
        {data.masterOn ? 'أي تخصص مفتوح هنا هيظهر للدكتور.' : 'مفيش نموذج هيظهر لأي دكتور لحد ما تفتحه من «مفاتيح الميزات».'}
      </p>

      <div className="results-list">
        {data.items.map((item) => {
          const form = item.form;
          const isOpen = open === item.specialtyId;
          return (
            <article className="result-card" key={item.specialtyId}>
              <h2>
                {item.nameAr}
                {form ? (
                  <span className="result-type">{form.isEnabled ? 'النموذج مفتوح' : 'النموذج مقفول'}</span>
                ) : (
                  <span className="result-type">مفيش نموذج</span>
                )}
                {!item.isActive ? <span className="result-type">تخصص مخفي</span> : null}
              </h2>
              <div className="result-meta" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {form ? (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        void call(`/manage/specialty-forms/${form.id}`, 'PATCH', { isEnabled: !form.isEnabled }).then((ok) => {
                          if (ok)
                            setMsg(form.isEnabled ? `اتقفل نموذج ${item.nameAr}: مش هيظهر لأي دكتور.` : `اتفتح نموذج ${item.nameAr}.`);
                        })
                      }
                    >
                      {form.isEnabled ? 'اقفل النموذج' : 'افتح النموذج'}
                    </button>
                    <button type="button" onClick={() => setOpen(isOpen ? '' : item.specialtyId)}>
                      {isOpen ? 'اقفل التعديل' : 'عدّل الحقول'}
                    </button>
                    <DeleteBtn
                      name={item.nameAr}
                      onDelete={async (reason) => {
                        const r = await api(`/manage/specialty-forms/${form.id}`, 'DELETE', { reason, confirmName: item.nameAr });
                        if (!r.ok) return errOf(r.data as Json);
                        const kept = (r.data as { withAnswers?: number }).withAnswers ?? 0;
                        setMsg(kept ? `اتحذف النموذج، و${kept} زيارة محفوظة بياناتها زي ما هي.` : 'اتحذف النموذج.');
                        void load();
                        return '';
                      }}
                    />
                  </>
                ) : (
                  <>
                    {item.templateKey && (
                      <button type="button" className="admin-submit" onClick={() => void applyTemplate(item)}>
                        ابدأ من قالب جاهز
                      </button>
                    )}
                    <button type="button" onClick={() => void createEmpty(item)}>
                      أنشئ نموذج فاضي
                    </button>
                  </>
                )}
              </div>

              {form && isOpen && (
                <div style={{ marginTop: 10 }}>
                  {form.sections.map((section, sectionIndex) => (
                    <div key={section.id} className="manage-panel" style={{ marginBottom: 10, opacity: section.isActive ? 1 : 0.6 }}>
                      <div className="result-meta" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                        <strong>{section.titleAr}</strong>
                        {section.isRepeatable && <span className="result-type">صفوف</span>}
                        {!section.isActive && <span className="result-type">مخفي</span>}
                        <button
                          type="button"
                          aria-label={`رفع ${section.titleAr}`}
                          disabled={sectionIndex === 0}
                          onClick={() => void moveSection(form, sectionIndex, -1)}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          aria-label={`تنزيل ${section.titleAr}`}
                          disabled={sectionIndex === form.sections.length - 1}
                          onClick={() => void moveSection(form, sectionIndex, 1)}
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void call(`/manage/specialty-forms/sections/${section.id}`, 'PATCH', { isActive: !section.isActive })
                          }
                        >
                          {section.isActive ? 'إخفاء القسم' : 'إظهار القسم'}
                        </button>
                        <EditBtn
                          fields={[{ key: 'titleAr', label: 'اسم القسم', value: section.titleAr }]}
                          onSave={async (changes) => {
                            const r = await api(`/manage/specialty-forms/sections/${section.id}`, 'PATCH', {
                              titleAr: String(changes.titleAr ?? section.titleAr),
                            });
                            if (!r.ok) return errOf(r.data as Json);
                            setMsg('اتحفظ اسم القسم.');
                            void load();
                            return '';
                          }}
                        />
                        <DeleteBtn
                          name={section.titleAr}
                          small
                          onDelete={async (reason) => {
                            const r = await api(`/manage/specialty-forms/sections/${section.id}`, 'DELETE', {
                              reason,
                              confirmName: section.titleAr,
                            });
                            if (!r.ok) return errOf(r.data as Json);
                            setMsg('اتحذف القسم. بيانات الزيارات اللي اتكتبت فيه زي ما هي.');
                            void load();
                            return '';
                          }}
                        />
                      </div>

                      <div className="results-list" style={{ marginTop: 8 }}>
                        {section.fields.map((field, fieldIndex) => (
                          <div
                            key={field.id}
                            style={{ borderTop: '1px solid #e3e8ec', paddingTop: 6, marginTop: 6, opacity: field.isActive ? 1 : 0.6 }}
                          >
                            <div className="result-meta" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                              <span>
                                <strong>{field.labelAr}</strong>
                                {field.unitAr ? ` (${field.unitAr})` : ''} — {TYPE_AR[field.type]}
                                {field.isRequired ? ' — مطلوب' : ''}
                                {field.type === 'DERIVED' && field.ruleKey
                                  ? ` — ${DERIVED_RULE_AR[field.ruleKey as keyof typeof DERIVED_RULE_AR]?.labelAr ?? field.ruleKey} من «${
                                      section.fields.find((x) => x.fieldKey === field.sourceFieldKey)?.labelAr ?? field.sourceFieldKey
                                    }»`
                                  : ''}
                                {field.isActive ? '' : ' — مخفي'}
                                {field.options.length ? ` — ${field.options.join('، ')}` : ''}
                              </span>
                              <button
                                type="button"
                                aria-label={`رفع ${field.labelAr}`}
                                disabled={fieldIndex === 0}
                                onClick={() => void moveField(section, fieldIndex, -1)}
                              >
                                ↑
                              </button>
                              <button
                                type="button"
                                aria-label={`تنزيل ${field.labelAr}`}
                                disabled={fieldIndex === section.fields.length - 1}
                                onClick={() => void moveField(section, fieldIndex, 1)}
                              >
                                ↓
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void call(`/manage/specialty-forms/fields/${field.id}`, 'PATCH', { isActive: !field.isActive })
                                }
                              >
                                {field.isActive ? 'إخفاء' : 'إظهار'}
                              </button>
                              <EditBtn
                                fields={[
                                  { key: 'labelAr', label: 'اسم الحقل', value: field.labelAr },
                                  { key: 'unitAr', label: 'الوحدة', value: field.unitAr ?? '' },
                                  { key: 'options', label: 'الاختيارات (بينهم فاصلة)', value: field.options.join('، ') },
                                ]}
                                onSave={async (changes) => {
                                  const r = await api(`/manage/specialty-forms/fields/${field.id}`, 'PATCH', {
                                    labelAr: String(changes.labelAr ?? field.labelAr),
                                    unitAr: String(changes.unitAr ?? ''),
                                    ...(field.type === 'SELECT' || field.type === 'TOOTH_MAP'
                                      ? {
                                          options: String(changes.options ?? '')
                                            .split(/[،,]/)
                                            .map((o) => o.trim())
                                            .filter(Boolean),
                                        }
                                      : {}),
                                  });
                                  if (!r.ok) return errOf(r.data as Json);
                                  setMsg('اتحفظ الحقل.');
                                  void load();
                                  return '';
                                }}
                              />
                              <DeleteBtn
                                name={field.labelAr}
                                small
                                onDelete={async (reason) => {
                                  const r = await api(`/manage/specialty-forms/fields/${field.id}`, 'DELETE', {
                                    reason,
                                    confirmName: field.labelAr,
                                  });
                                  if (!r.ok) return errOf(r.data as Json);
                                  setMsg('اتحذف الحقل. اللي اتكتب بيه في زيارات قديمة فضل مكانه.');
                                  void load();
                                  return '';
                                }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>

                      {fieldDraft.sectionId === section.id ? (
                        <div className="manage-panel" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                          <input
                            aria-label="اسم الحقل"
                            placeholder="اسم الحقل، مثال: الوزن"
                            value={fieldDraft.labelAr}
                            onChange={(e) => setFieldDraft({ ...fieldDraft, labelAr: e.target.value })}
                            style={{ padding: 8 }}
                          />
                          <select
                            aria-label="نوع الحقل"
                            value={fieldDraft.type}
                            onChange={(e) => setFieldDraft({ ...fieldDraft, type: e.target.value as FieldType })}
                            style={{ padding: 8 }}
                          >
                            {(Object.keys(TYPE_AR) as FieldType[]).map((type) => (
                              <option key={type} value={type}>
                                {TYPE_AR[type]}
                              </option>
                            ))}
                          </select>
                          <input
                            aria-label="الوحدة"
                            placeholder="الوحدة (كجم، سم…)"
                            value={fieldDraft.unitAr}
                            onChange={(e) => setFieldDraft({ ...fieldDraft, unitAr: e.target.value })}
                            style={{ padding: 8, maxWidth: 140 }}
                          />
                          {fieldDraft.type === 'DERIVED' && (
                            <>
                              <select
                                aria-label="قاعدة الحساب"
                                value={fieldDraft.ruleKey}
                                onChange={(e) => setFieldDraft({ ...fieldDraft, ruleKey: e.target.value })}
                                style={{ padding: 8 }}
                              >
                                <option value="">اختار القاعدة</option>
                                {DERIVED_RULES.map((rule) => (
                                  <option key={rule} value={rule}>
                                    {DERIVED_RULE_AR[rule].labelAr}
                                  </option>
                                ))}
                              </select>
                              <select
                                aria-label="الحقل اللي بيقرا منه"
                                value={fieldDraft.sourceFieldKey}
                                onChange={(e) => setFieldDraft({ ...fieldDraft, sourceFieldKey: e.target.value })}
                                style={{ padding: 8 }}
                              >
                                <option value="">بيقرا من…</option>
                                {section.fields
                                  .filter((f) => f.type !== 'DERIVED')
                                  .map((f) => (
                                    <option key={f.fieldKey} value={f.fieldKey}>
                                      {f.labelAr}
                                    </option>
                                  ))}
                              </select>
                            </>
                          )}
                          {(fieldDraft.type === 'SELECT' || fieldDraft.type === 'TOOTH_MAP') && (
                            <input
                              aria-label="الاختيارات"
                              placeholder="الاختيارات بينهم فاصلة"
                              value={fieldDraft.options}
                              onChange={(e) => setFieldDraft({ ...fieldDraft, options: e.target.value })}
                              style={{ padding: 8 }}
                            />
                          )}
                          <button
                            type="button"
                            className="admin-submit"
                            onClick={async () => {
                              const ok = await call(`/manage/specialty-forms/sections/${section.id}/fields`, 'POST', {
                                labelAr: fieldDraft.labelAr,
                                type: fieldDraft.type,
                                unitAr: fieldDraft.unitAr || null,
                                options:
                                  fieldDraft.type === 'SELECT' || fieldDraft.type === 'TOOTH_MAP'
                                    ? fieldDraft.options
                                        .split(/[،,]/)
                                        .map((o) => o.trim())
                                        .filter(Boolean)
                                    : undefined,
                              });
                              if (ok) {
                                setMsg('اتضاف الحقل.');
                                setFieldDraft(emptyDraft);
                              }
                            }}
                          >
                            ضيف الحقل
                          </button>
                          <button
                            type="button"
                            onClick={() => setFieldDraft({ sectionId: '', labelAr: '', type: 'TEXT', unitAr: '', options: '' })}
                          >
                            إلغاء
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          style={{ marginTop: 8 }}
                          onClick={() => setFieldDraft({ ...emptyDraft, sectionId: section.id })}
                        >
                          ضيف حقل في «{section.titleAr}»
                        </button>
                      )}
                    </div>
                  ))}

                  <div className="manage-panel" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    <input
                      aria-label="اسم القسم الجديد"
                      placeholder="اسم قسم جديد، مثال: القياسات"
                      value={newSection}
                      onChange={(e) => setNewSection(e.target.value)}
                      style={{ padding: 8 }}
                    />
                    <button
                      type="button"
                      className="admin-submit"
                      onClick={async () => {
                        const ok = await call(`/manage/specialty-forms/${form.id}/sections`, 'POST', { titleAr: newSection });
                        if (ok) {
                          setMsg('اتضاف القسم.');
                          setNewSection('');
                        }
                      }}
                    >
                      ضيف قسم
                    </button>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </>
  );
}
