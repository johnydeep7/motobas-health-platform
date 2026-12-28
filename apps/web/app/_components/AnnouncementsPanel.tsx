'use client';

import { useCallback, useEffect, useState } from 'react';

/**
 * The owner's announcements: write one, switch it on and off, edit it, delete it, and read what visitors did with it.
 *
 * Everything here is his: the words, where it shows (site, app, or both), how it shows (a bar or a modal), whether it
 * has a button, the dates it runs and whether a visitor may close it. The counters on each row are the point of the
 * screen: seen, dismissed and clicked over the last 30 days, so the wording can be judged by numbers instead of taste.
 */
type Row = {
  id: string;
  bodyAr: string;
  audience: string;
  style: string;
  trigger: string;
  buttonLabel: string | null;
  buttonUrl: string | null;
  startsAt: string | null;
  endsAt: string | null;
  isActive: boolean;
  dismissible: boolean;
  createdAt: string;
  updatedAt: string;
  counts: { seen: number; dismissed: number; clicked: number };
  countedDays: number;
};
type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: unknown }>;

const AUDIENCE: Record<string, string> = { WEB: 'الموقع بس', APP: 'التطبيق بس', BOTH: 'الموقع والتطبيق' };
const STYLE: Record<string, string> = { BAR: 'شريط فوق الصفحة', MODAL: 'نافذة تفتح مع الصفحة' };
const TRIGGER: Record<string, string> = {
  PAGE_LOAD: 'أول ما الصفحة تفتح',
  AFTER_BOOKING: 'بعد ما الزائر يحجز فعلاً (موبايل بس)',
};

/** datetime-local shows the admin's own clock; the API stores instants. */
const toLocalInput = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const fromLocalInput = (value: string) => {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
};

const emptyForm = {
  bodyAr: '',
  audience: 'BOTH',
  style: 'BAR',
  trigger: 'PAGE_LOAD',
  buttonLabel: '',
  buttonUrl: '',
  startsAt: '',
  endsAt: '',
  dismissible: true,
  isActive: true,
};
type Form = typeof emptyForm;

export default function AnnouncementsPanel({ call }: { call: Call }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(true);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [form, setForm] = useState<Form>(emptyForm);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Form>(emptyForm);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [confirmName, setConfirmName] = useState('');
  const [reason, setReason] = useState('');

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setBusy(true);
      const r = await call('/manage/announcements', 'GET', undefined, signal);
      if (signal?.aborted) return;
      setBusy(false);
      if (r.ok && Array.isArray(r.data)) setRows(r.data as Row[]);
      else setErr('مش قادرين نجيب الإعلانات دلوقتي.');
    },
    [call],
  );
  // The desk moves between panels all day, so this one is unmounted often and its read can still be in flight.
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const submit = async () => {
    setErr('');
    setMsg('');
    if (form.bodyAr.trim().length < 2) {
      setErr('اكتب نص الإعلان.');
      return;
    }
    if (Boolean(form.buttonLabel.trim()) !== Boolean(form.buttonUrl.trim())) {
      setErr('الزرار محتاج عنوان ولينك مع بعض، أو سيبهم فاضيين.');
      return;
    }
    const body = {
      bodyAr: form.bodyAr.trim(),
      audience: form.audience,
      style: form.style,
      trigger: form.trigger,
      buttonLabel: form.buttonLabel.trim() || undefined,
      buttonUrl: form.buttonUrl.trim() || undefined,
      startsAt: fromLocalInput(form.startsAt) || undefined,
      endsAt: fromLocalInput(form.endsAt) || undefined,
      dismissible: form.dismissible,
      isActive: form.isActive,
    };
    const r = await call('/manage/announcements', 'POST', body);
    if (!r.ok) {
      setErr(readError(r.data, 'مقدرناش نحفظ الإعلان. راجع البيانات.'));
      return;
    }
    setCreating(false);
    setForm(emptyForm);
    setMsg('الإعلان اتحفظ.');
    await load();
  };

  const saveEdit = async (row: Row) => {
    setErr('');
    setMsg('');
    if (editForm.bodyAr.trim().length < 2) {
      setErr('اكتب نص الإعلان.');
      return;
    }
    if (Boolean(editForm.buttonLabel.trim()) !== Boolean(editForm.buttonUrl.trim())) {
      setErr('الزرار محتاج عنوان ولينك مع بعض.');
      return;
    }
    // An empty field is sent as an empty string, which the API reads as "clear it".
    const r = await call(`/manage/announcements/${row.id}`, 'PATCH', {
      bodyAr: editForm.bodyAr.trim(),
      audience: editForm.audience,
      style: editForm.style,
      trigger: editForm.trigger,
      buttonLabel: editForm.buttonLabel.trim(),
      buttonUrl: editForm.buttonUrl.trim(),
      startsAt: fromLocalInput(editForm.startsAt),
      endsAt: fromLocalInput(editForm.endsAt),
      dismissible: editForm.dismissible,
      isActive: editForm.isActive,
    });
    if (!r.ok) {
      setErr(readError(r.data, 'مقدرناش نعدّل الإعلان.'));
      return;
    }
    setEditing(null);
    setMsg('التعديل اتحفظ.');
    await load();
  };

  const toggle = async (row: Row) => {
    setErr('');
    setMsg('');
    const r = await call(`/manage/announcements/${row.id}/active`, 'POST', {
      active: !row.isActive,
      reason: row.isActive ? 'إيقاف الإعلان من لوحة التحكم' : 'تشغيل الإعلان من لوحة التحكم',
    });
    if (!r.ok) {
      setErr(readError(r.data, 'مقدرناش نغيّر حالة الإعلان.'));
      return;
    }
    setMsg(row.isActive ? 'الإعلان اتوقف، ومش هيظهر لحد.' : 'الإعلان اتشغّل.');
    await load();
  };

  const remove = async () => {
    if (!deleting) return;
    setErr('');
    setMsg('');
    if (confirmName.trim() !== deleting.bodyAr.trim()) {
      setErr('اكتب نص الإعلان نفسه للتأكيد.');
      return;
    }
    if (reason.trim().length < 5) {
      setErr('اكتب سبب 5 حروف على الأقل.');
      return;
    }
    const r = await call(`/manage/announcements/${deleting.id}`, 'DELETE', { reason: reason.trim(), confirmName: confirmName.trim() });
    if (!r.ok) {
      setErr(readError(r.data, 'مقدرناش نحذف الإعلان.'));
      return;
    }
    setDeleting(null);
    setConfirmName('');
    setReason('');
    setMsg('الإعلان اتحذف، ونصه اتسجل في سجل التدقيق.');
    await load();
  };

  const startEdit = (row: Row) => {
    setEditing(row.id);
    setErr('');
    setMsg('');
    setEditForm({
      bodyAr: row.bodyAr,
      audience: row.audience,
      style: row.style,
      trigger: row.trigger,
      buttonLabel: row.buttonLabel ?? '',
      buttonUrl: row.buttonUrl ?? '',
      startsAt: toLocalInput(row.startsAt),
      endsAt: toLocalInput(row.endsAt),
      dismissible: row.dismissible,
      isActive: row.isActive,
    });
  };

  return (
    <section>
      <p className="eyebrow">إعلانات الموقع والتطبيق</p>
      <h2>الإعلانات</h2>
      <p className="hint">
        إعلان بيظهر للزوار على الموقع أو جوه التطبيق، شريط فوق الصفحة أو نافذة. تقدر توقفه في أي وقت، والزائر اللي بيقفله مش هيشوفه تاني على
        جهازه.
      </p>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '10px 0' }}>
        <button
          type="button"
          onClick={() => {
            setCreating((v) => !v);
            setErr('');
            setMsg('');
          }}
        >
          {creating ? 'إلغاء' : 'إعلان جديد'}
        </button>
        <button type="button" onClick={() => void load()} disabled={busy}>
          {busy ? 'جاري التحديث...' : 'تحديث'}
        </button>
      </div>

      {msg && (
        <p role="status" className="manage-message">
          {msg}
        </p>
      )}
      {err && (
        <p role="alert" className="manage-message">
          {err}
        </p>
      )}

      {creating && (
        <div className="facility-add">
          <AnnouncementFields form={form} setForm={setForm} />
          <button type="button" onClick={() => void submit()}>
            حفظ الإعلان
          </button>
        </div>
      )}

      {!busy && !rows.length && <p className="hint">مفيش إعلانات لسه. أول إعلان تكتبه هنا هو اللي هيظهر للزوار.</p>}

      <div className="facility-admin-list">
        {rows.map((row) => (
          <div className="facility-admin-row" key={row.id}>
            {editing === row.id ? (
              <>
                <AnnouncementFields form={editForm} setForm={setEditForm} />
                <div className="facility-row-actions">
                  <button type="button" onClick={() => void saveEdit(row)}>
                    حفظ التعديل
                  </button>
                  <button type="button" onClick={() => setEditing(null)}>
                    إلغاء
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="facility-row-main">
                  <span className={`facility-badge ${row.isActive ? 'ok' : 'off'}`}>{row.isActive ? 'شغال' : 'متوقف'}</span>
                  <strong>{row.bodyAr}</strong>
                </div>
                <p className="hint">
                  {AUDIENCE[row.audience] ?? row.audience} · {STYLE[row.style] ?? row.style} · {TRIGGER[row.trigger] ?? row.trigger}
                  {row.buttonUrl ? <> · زرار «{row.buttonLabel}»</> : null}
                  {row.dismissible ? ' · الزائر يقدر يقفله' : ' · مش بيتقفل نهائي'}
                </p>
                <p className="hint">
                  {row.startsAt ? `من ${new Date(row.startsAt).toLocaleString('ar-EG')}` : 'من غير تاريخ بداية'}
                  {' — '}
                  {row.endsAt ? `لحد ${new Date(row.endsAt).toLocaleString('ar-EG')}` : 'من غير تاريخ نهاية'}
                </p>
                <p className="hint">
                  آخر {row.countedDays} يوم: شافه {row.counts.seen} · قفله {row.counts.dismissed} · ضغط الزرار {row.counts.clicked}
                </p>
                <div className="facility-row-actions">
                  <button type="button" onClick={() => void toggle(row)}>
                    {row.isActive ? 'إيقاف' : 'تشغيل'}
                  </button>
                  <button type="button" onClick={() => startEdit(row)}>
                    تعديل
                  </button>
                  <button
                    type="button"
                    className="danger-button"
                    onClick={() => {
                      setDeleting(row);
                      setConfirmName('');
                      setReason('');
                      setErr('');
                    }}
                  >
                    حذف
                  </button>
                </div>
                {deleting?.id === row.id && (
                  <div style={{ display: 'grid', gap: 6, marginTop: 8, border: '1px solid #d33', borderRadius: 8, padding: 8 }}>
                    <p className="hint">الحذف نهائي، والنص بيتسجل في سجل التدقيق عشان تقدر تكتبه تاني لو حبيت.</p>
                    <input
                      aria-label="سبب الحذف"
                      placeholder="سبب الحذف (5 حروف على الأقل)"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                    />
                    <input
                      aria-label="تأكيد نص الإعلان"
                      placeholder="انسخ نص الإعلان هنا للتأكيد"
                      value={confirmName}
                      onChange={(e) => setConfirmName(e.target.value)}
                    />
                    <div className="facility-row-actions">
                      <button type="button" className="danger-button" onClick={() => void remove()}>
                        تأكيد الحذف
                      </button>
                      <button type="button" onClick={() => setDeleting(null)}>
                        إلغاء
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function AnnouncementFields({ form, setForm }: { form: Form; setForm: (f: Form) => void }) {
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm({ ...form, [key]: value });
  return (
    <div className="facility-edit">
      <label>
        نص الإعلان
        <textarea aria-label="نص الإعلان" rows={3} maxLength={500} value={form.bodyAr} onChange={(e) => set('bodyAr', e.target.value)} />
      </label>
      <label>
        فين يظهر
        <select aria-label="الجمهور" value={form.audience} onChange={(e) => set('audience', e.target.value)}>
          {Object.entries(AUDIENCE).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        شكله إيه
        <select aria-label="الشكل" value={form.style} onChange={(e) => set('style', e.target.value)}>
          {Object.entries(STYLE).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        إمتى يظهر
        <select aria-label="وقت الظهور" value={form.trigger} onChange={(e) => set('trigger', e.target.value)}>
          {Object.entries(TRIGGER).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        عنوان الزرار (اختياري)
        <input
          aria-label="عنوان الزرار"
          maxLength={60}
          value={form.buttonLabel}
          onChange={(e) => set('buttonLabel', e.target.value)}
          placeholder="مثلاً: نزّل التطبيق"
        />
      </label>
      <label>
        لينك الزرار (اختياري)
        <input
          aria-label="لينك الزرار"
          dir="ltr"
          maxLength={500}
          value={form.buttonUrl}
          onChange={(e) => set('buttonUrl', e.target.value)}
          placeholder="https://"
        />
      </label>
      <label>
        يبدأ من (اختياري)
        <input aria-label="يبدأ من" type="datetime-local" value={form.startsAt} onChange={(e) => set('startsAt', e.target.value)} />
      </label>
      <label>
        ينتهي في (اختياري)
        <input aria-label="ينتهي في" type="datetime-local" value={form.endsAt} onChange={(e) => set('endsAt', e.target.value)} />
      </label>
      <label>
        <input type="checkbox" checked={form.dismissible} onChange={(e) => set('dismissible', e.target.checked)} /> الزائر يقدر يقفله (ومش
        هيشوفه تاني)
      </label>
      <label>
        <input type="checkbox" checked={form.isActive} onChange={(e) => set('isActive', e.target.checked)} /> شغال دلوقتي
      </label>
    </div>
  );
}

function readError(data: unknown, fallback: string): string {
  const body = data as { message?: string | string[] } | null;
  const message = Array.isArray(body?.message) ? body?.message[0] : body?.message;
  return typeof message === 'string' && message.trim() ? `${fallback} (${message})` : fallback;
}
