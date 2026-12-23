'use client';

import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { doctorProfileHref } from '../../../_lib/doctor-profile-model';
import { shrinkImage, type ShrunkImage } from '../../../_lib/shrink-image';
import { api } from '../reads';
import { errOf } from '../shared';
import type { Doctor, Json, Specialty } from '../types';
import styles from './doctor-editor.module.css';

type Entry = { kind: 'CERTIFICATE' | 'LICENSE'; title: string; issuer: string; year: number; isVisible: boolean };
type Section = { heading: string; body: string; isVisible: boolean };
type Saved = {
  verification: string;
  published: boolean;
  publicBio: string;
  yearsExperience: number | null;
  specialtyIds: string[];
  credentials: Entry[];
  sections: Section[];
  photoVersion: number | null;
};
type Draft = Omit<Saved, 'yearsExperience' | 'credentials' | 'sections'> & {
  yearsExperience: string;
  credentials: Array<Omit<Entry, 'year'> & { key: number; year: string }>;
  sections: Array<Section & { key: number }>;
};
const initialDraft = (saved: Saved): Draft => ({
  ...saved,
  yearsExperience: saved.yearsExperience === null ? '' : String(saved.yearsExperience),
  credentials: saved.credentials.map((c, i) => ({ ...c, key: i, year: String(c.year) })),
  sections: saved.sections.map((s, i) => ({ ...s, key: i })),
});
function shift<T>(rows: T[], at: number, delta: number): T[] {
  const copy = [...rows];
  const next = at + delta;
  if (next < 0 || next >= rows.length) return rows;
  [copy[at], copy[next]] = [copy[next], copy[at]];
  return copy;
}
const MAX_BYTES = 150_000;
const FILE_LIMIT = 12 * 1024 * 1024;

export function DoctorProfileEditor({ doctor, specialties, onSaved }: { doctor: Doctor; specialties: Specialty[]; onSaved: () => void }) {
  const heading = useId();
  const [draft, setDraft] = useState<Draft>();
  const [photo, setPhoto] = useState<ShrunkImage | null>();
  const [specialtyQuery, setSpecialtyQuery] = useState('');
  const [savedPublished, setSavedPublished] = useState(false);
  const [nextKey, setNextKey] = useState(20);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const path = `/manage/doctors/${doctor.id}/public-profile`;
  const patch = (change: Partial<Draft>) => setDraft((current) => current && { ...current, ...change });
  const addKey = () => {
    setNextKey(nextKey + 1);
    return nextKey;
  };

  async function open() {
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const result = await api(path);
      if (!result.ok) {
        setError(errOf(result.data as Json));
        return;
      }
      const saved = result.data as Saved;
      setDraft(initialDraft(saved));
      setPhoto(undefined);
      setSavedPublished(saved.published);
      setSpecialtyQuery('');
    } catch {
      setError('تعذّر تحميل صفحة الطبيب. جرّب مرة تانية.');
    } finally {
      setBusy(false);
    }
  }

  async function preparePhoto(file?: File) {
    if (!file) return;
    if (file.size > FILE_LIMIT) {
      setError('اختار صورة أقل من ١٢ ميجابايت.');
      return;
    }
    setBusy(true);
    setError('');
    setStatus('');
    try {
      let image = await shrinkImage(file, 640, 0.82);
      if (image && image.data.length > (MAX_BYTES * 4) / 3) image = await shrinkImage(file, 480, 0.7);
      if (!image || image.data.length > (MAX_BYTES * 4) / 3) {
        setError('ما قدرناش نجهّز الصورة. جرّب صورة JPEG أو PNG أصغر.');
        return;
      }
      setPhoto(image);
    } catch {
      setError('ما قدرناش نفتح الصورة. جرّب صورة تانية.');
    } finally {
      setBusy(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || busy) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const result = await api(path, 'PATCH', {
        published: draft.published,
        publicBio: draft.publicBio,
        yearsExperience: draft.yearsExperience === '' ? null : Number(draft.yearsExperience),
        specialtyIds: draft.specialtyIds,
        credentials: draft.credentials.map(({ key: _, ...c }) => ({ ...c, year: Number(c.year) })),
        sections: draft.sections.map(({ key: _, ...s }) => s),
        photo: photo ? { data: photo.data, mimeType: photo.mimeType } : photo,
      });
      if (!result.ok) {
        const data = result.data as Json;
        setError(
          Array.isArray(data.message) ? 'راجع الحقول، وخصوصًا الاسم والجهة والسنة في الشهادات، والعنوان والمحتوى في الأقسام.' : errOf(data),
        );
        return;
      }
      const saved = result.data as Saved;
      setDraft(initialDraft(saved));
      setPhoto(undefined);
      setSavedPublished(saved.published);
      setStatus(saved.published ? 'اتحفظت الصفحة وهي ظاهرة للمرضى.' : 'اتحفظت الصفحة كمسودة مخفية عن المرضى.');
      onSaved();
    } catch {
      setError('تعذّر حفظ الصفحة. جرّب مرة تانية.');
    } finally {
      setBusy(false);
    }
  }

  const errors = error && (
    <p role="alert" className={styles.error}>
      {error}
    </p>
  );
  if (!draft)
    return (
      <div className={styles.launch}>
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void open()}>
          {busy ? 'جارٍ التحميل…' : 'إدارة صفحة الطبيب'}
        </button>
        {errors}
      </div>
    );

  const photoSrc =
    photo === null
      ? ''
      : photo
        ? `data:image/jpeg;base64,${photo.data}`
        : draft.photoVersion !== null
          ? `/api/v1/platform-admin/manage/doctors/${doctor.id}/portrait?v=${draft.photoVersion}`
          : '';
  const verified = doctor.verification === 'VERIFIED';
  const publicationChecked = verified && savedPublished;
  const currentYear = new Date().getFullYear();
  return (
    <form className={styles.editor} aria-labelledby={heading} onSubmit={(event) => void save(event)}>
      <div className={styles.lead}>
        <h3 id={heading}>صفحة الطبيب للمرضى</h3>
        <p className="note">اختار اللي يظهر للمرضى، وبعدها احفظ. الأقسام المخفية تفضل محفوظة هنا.</p>
        {!verified && <p className="note">لازم توثّق الطبيب قبل ما تنشر صفحته.</p>}
        {draft.published && !verified && <p className="note">الصفحة مش ظاهرة حاليًا لأن التوثيق موقوف.</p>}
      </div>
      <fieldset disabled={busy} className={styles.fields}>
        <legend className={styles.legend}>البيانات الأساسية</legend>
        <label className={styles.check}>
          <input
            type="checkbox"
            disabled={!verified && !draft.published}
            checked={draft.published}
            onChange={(e) => patch({ published: e.target.checked })}
          />{' '}
          نشر صفحة الطبيب للمرضى بعد الحفظ
        </label>
        <div className={styles.photoRow}>
          {photoSrc && <img className={styles.portrait} src={photoSrc} width={96} height={96} alt="معاينة صورة الطبيب" />}
          <div>
            <label className={`btn btn-ghost ${styles.upload}`}>
              رفع صورة للصفحة العامة
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.currentTarget.value = '';
                  void preparePhoto(file);
                }}
              />
            </label>
            {photoSrc && (
              <button type="button" className="btn btn-ghost" onClick={() => setPhoto(null)}>
                إزالة الصورة عند الحفظ
              </button>
            )}
            {photo === null && <p className="note">هتتشال الصورة عند الحفظ.</p>}
          </div>
        </div>
        <div className={styles.columns}>
          <label className={styles.field}>
            نبذة عن الطبيب
            <textarea maxLength={1500} rows={4} value={draft.publicBio} onChange={(e) => patch({ publicBio: e.target.value })} />
          </label>
          <label className={styles.field}>
            سنوات الخبرة
            <input
              type="number"
              min={0}
              max={80}
              inputMode="numeric"
              value={draft.yearsExperience}
              onChange={(e) => patch({ yearsExperience: e.target.value })}
            />
          </label>
        </div>
        <details className={styles.specialtyPicker}>
          <summary>
            التخصصات:{' '}
            {specialties
              .filter((s) => draft.specialtyIds.includes(s.id))
              .map((s) => s.nameAr)
              .join('، ') || 'لم يُحدد'}
          </summary>
          <p className="note">اختار حتى ١٠ تخصصات. دي نفس التخصصات اللي بتظهر في البحث والدليل.</p>
          <label className={styles.field}>
            ابحث عن تخصص
            <input type="search" value={specialtyQuery} onChange={(e) => setSpecialtyQuery(e.target.value)} />
          </label>
          <div className={styles.pickList}>
            {specialties
              .filter(
                (s) =>
                  s.kind === 'SPECIALITY' && (s.isActive || draft.specialtyIds.includes(s.id)) && s.nameAr.includes(specialtyQuery.trim()),
              )
              .map((s) => {
                const selected = draft.specialtyIds.includes(s.id);
                return (
                  <label key={s.id} className={styles.check}>
                    <input
                      type="checkbox"
                      checked={selected}
                      disabled={!selected && draft.specialtyIds.length >= 10}
                      onChange={(e) =>
                        patch({
                          specialtyIds: e.target.checked ? [...draft.specialtyIds, s.id] : draft.specialtyIds.filter((id) => id !== s.id),
                        })
                      }
                    />{' '}
                    {s.nameAr}
                    {!s.isActive && ' (موقوف)'}
                  </label>
                );
              })}
          </div>
        </details>
      </fieldset>
      <fieldset disabled={busy} className={styles.fields}>
        <legend className={styles.legend}>الشهادات والتراخيص</legend>
        {draft.credentials.map((c, i) => {
          const edit = (value: Partial<Omit<Entry, 'year'> & { year: string }>) =>
            patch({ credentials: draft.credentials.map((row) => (row.key === c.key ? { ...row, ...value } : row)) });
          return (
            <fieldset className={styles.subgroup} key={c.key}>
              <legend>الشهادة أو الترخيص {i + 1}</legend>
              <div className={styles.columns}>
                <label className={styles.field}>
                  النوع
                  <select value={c.kind} onChange={(e) => edit({ kind: e.target.value as Entry['kind'] })}>
                    <option value="CERTIFICATE">شهادة</option>
                    <option value="LICENSE">ترخيص</option>
                  </select>
                </label>
                <label className={styles.field}>
                  اسم الشهادة أو الترخيص
                  <input required maxLength={160} value={c.title} onChange={(e) => edit({ title: e.target.value })} />
                </label>
                <label className={styles.field}>
                  الجهة المصدرة
                  <input required maxLength={160} value={c.issuer} onChange={(e) => edit({ issuer: e.target.value })} />
                </label>
                <label className={styles.field}>
                  سنة الإصدار
                  <input
                    required
                    type="number"
                    min={1900}
                    max={currentYear}
                    value={c.year}
                    onChange={(e) => edit({ year: e.target.value })}
                  />
                </label>
              </div>
              <label className={styles.check}>
                <input type="checkbox" checked={c.isVisible} onChange={(e) => edit({ isVisible: e.target.checked })} /> إظهار للمرضى
              </label>
              <OrderButtons
                kind="الشهادة أو الترخيص"
                index={i}
                count={draft.credentials.length}
                move={(delta) => patch({ credentials: shift(draft.credentials, i, delta) })}
                remove={() => patch({ credentials: draft.credentials.filter((row) => row.key !== c.key) })}
              />
            </fieldset>
          );
        })}
        <button
          type="button"
          className="btn btn-ghost"
          disabled={draft.credentials.length >= 15}
          onClick={() =>
            patch({
              credentials: [...draft.credentials, { key: addKey(), kind: 'CERTIFICATE', title: '', issuer: '', year: '', isVisible: true }],
            })
          }
        >
          إضافة شهادة أو ترخيص
        </button>
      </fieldset>
      <fieldset disabled={busy} className={styles.fields}>
        <legend className={styles.legend}>أقسام إضافية</legend>
        <p className="note">تقدر تضيف لحد ١٢ قسم، مثلاً مجالات الاهتمام أو اللغات.</p>
        {draft.sections.map((s, i) => {
          const edit = (value: Partial<Section>) =>
            patch({ sections: draft.sections.map((row) => (row.key === s.key ? { ...row, ...value } : row)) });
          return (
            <fieldset className={styles.subgroup} key={s.key}>
              <legend>القسم {i + 1}</legend>
              <label className={styles.field}>
                عنوان القسم
                <input required maxLength={120} value={s.heading} onChange={(e) => edit({ heading: e.target.value })} />
              </label>
              <label className={styles.field}>
                محتوى القسم
                <textarea required maxLength={1500} rows={3} value={s.body} onChange={(e) => edit({ body: e.target.value })} />
              </label>
              <label className={styles.check}>
                <input type="checkbox" checked={s.isVisible} onChange={(e) => edit({ isVisible: e.target.checked })} /> إظهار للمرضى
              </label>
              <OrderButtons
                kind="القسم"
                index={i}
                count={draft.sections.length}
                move={(delta) => patch({ sections: shift(draft.sections, i, delta) })}
                remove={() => patch({ sections: draft.sections.filter((row) => row.key !== s.key) })}
              />
            </fieldset>
          );
        })}
        <button
          type="button"
          className="btn btn-ghost"
          disabled={draft.sections.length >= 12}
          onClick={() => patch({ sections: [...draft.sections, { key: addKey(), heading: '', body: '', isVisible: true }] })}
        >
          إضافة قسم
        </button>
      </fieldset>
      {errors}
      <div role="status">{status}</div>
      <div className={styles.actions}>
        <button type="submit" className="btn btn-brand" disabled={busy || (draft.published && !verified)}>
          {busy ? 'جارٍ التنفيذ…' : 'حفظ صفحة الطبيب'}
        </button>
        {publicationChecked && (
          <a className="btn btn-ghost" href={doctorProfileHref(doctor.id)} target="_blank" rel="noopener">
            فتح الصفحة المنشورة
          </a>
        )}
        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy}
          onClick={() => {
            setDraft(undefined);
            setPhoto(undefined);
            setError('');
          }}
        >
          إغلاق المحرر
        </button>
      </div>
    </form>
  );
}

function OrderButtons({
  kind,
  index,
  count,
  move,
  remove,
}: {
  kind: string;
  index: number;
  count: number;
  move: (delta: number) => void;
  remove: () => void;
}) {
  return (
    <div className={styles.actions}>
      <button
        type="button"
        className="btn btn-ghost"
        disabled={index === 0}
        aria-label={`حرّك ${kind} ${index + 1} لفوق`}
        onClick={() => move(-1)}
      >
        لفوق
      </button>
      <button
        type="button"
        className="btn btn-ghost"
        disabled={index === count - 1}
        aria-label={`حرّك ${kind} ${index + 1} لتحت`}
        onClick={() => move(1)}
      >
        لتحت
      </button>
      <button type="button" className="btn btn-ghost" aria-label={`حذف ${kind} ${index + 1}`} onClick={remove}>
        حذف
      </button>
    </div>
  );
}
