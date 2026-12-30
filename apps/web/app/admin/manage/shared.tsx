'use client';

// The pieces every admin tab uses: the delete, edit and reason buttons, the opening-hours editor, and the
// two parsers behind them.

import { useState } from 'react';
import { WEEKDAYS } from './labels';

import type { Json, Listing, EField } from './types';
import { api } from './reads';
import { serverErrorText } from '../../_lib/server-error';

// Every section's reads go through the shared cache in ./reads: one answer per question, joined while it is on its
// way, dropped by any write. That file says why.
export { api, forgetReads, onSessionLost, prefetchReads, openPanel } from './reads';

/** The API's own Arabic message when it sent one, otherwise a plain failure line. */
export const errOf = (data: Json) => {
  // The API sends a stable code with the values its sentence needs, so the words come from the shared list in
  // packages/contracts and the panel reads Arabic whichever surface the refusal came from.
  return serverErrorText(data, 'العملية فشلت.');
};

/**
 * `name` is what the admin is asked to type. `accepts` widens that to every identifier the row shows (email, phone,
 * display name): typing the name the row displays must work, whichever of the three the server prefers.
 */
export function DeleteBtn({
  name,
  accepts,
  onDelete,
  small,
}: {
  name: string;
  accepts?: string[];
  onDelete: (reason: string) => Promise<string>;
  small?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  if (!open)
    return (
      <button
        type="button"
        className="danger-button"
        style={small ? { fontSize: 12, padding: '4px 8px' } : undefined}
        onClick={() => setOpen(true)}
      >
        حذف
      </button>
    );
  return (
    <span
      style={{ display: 'inline-flex', flexDirection: 'column', gap: 4, border: '1px solid #d33', borderRadius: 8, padding: 8, margin: 4 }}
    >
      <input
        aria-label="سبب الحذف"
        placeholder="سبب الحذف (5 حروف على الأقل)"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        style={{ padding: 6 }}
      />
      <input
        aria-label="تأكيد الاسم"
        placeholder={`اكتب الاسم للتأكيد: ${name}`}
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        style={{ padding: 6 }}
      />
      {err && <span style={{ color: '#b00', fontSize: 12 }}>{err}</span>}
      <span>
        <button
          type="button"
          className="btn-danger"
          onClick={() => {
            if (reason.trim().length < 5) {
              setErr('اكتب سبب 5 حروف على الأقل.');
              return;
            }
            const typed = confirm.trim();
            const allowed = [name, ...(accepts ?? [])].map((value) => (value ?? '').trim()).filter(Boolean);
            if (!typed || !allowed.includes(typed)) {
              // Naming what it accepts is the difference between a refusal and an instruction: the box asked for «الاسم»
              // while the value it wanted was a reference, and the row shows both.
              setErr(
                allowed.length
                  ? `اكتب بالظبط واحد من دول: ${allowed.join(' أو ')}.`
                  : 'الصف ده مفيهوش قيمة تتكتب للتأكيد. حدّث الصفحة وجرّب تاني.',
              );
              return;
            }
            void onDelete(reason.trim()).then((m) => {
              if (m) setErr(m);
              else setOpen(false);
            });
          }}
        >
          تأكيد الحذف
        </button>
        <button type="button" onClick={() => setOpen(false)}>
          إلغاء
        </button>
      </span>
    </span>
  );
}

export function ReasonBtn({ label, danger, onRun }: { label: string; danger?: boolean; onRun: (reason: string) => Promise<string> }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  if (!open)
    return (
      <button type="button" className={danger ? 'danger-button' : undefined} onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  return (
    <span style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
      <input
        aria-label="سبب القرار"
        placeholder="سبب القرار (5 حروف+)"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        style={{ padding: 6 }}
      />
      {err && <span style={{ color: '#b00', fontSize: 12 }}>{err}</span>}
      <button
        type="button"
        onClick={() => {
          if (reason.trim().length < 5) {
            setErr('اكتب سبب 5 حروف على الأقل.');
            return;
          }
          void onRun(reason.trim()).then((m) => {
            if (m) setErr(m);
            else {
              setOpen(false);
              setReason('');
            }
          });
        }}
      >
        تنفيذ
      </button>
      <button type="button" onClick={() => setOpen(false)}>
        إلغاء
      </button>
    </span>
  );
}

export function EditBtn({
  fields,
  onSave,
  needReason,
  small,
  label,
  clearable,
}: {
  fields: EField[];
  onSave: (changes: Record<string, string | number>, reason: string) => Promise<string>;
  needReason?: boolean;
  small?: boolean;
  label?: string;
  /**
   * Keys where an emptied box means «امسح القيمة», not «مفيش تغيير». Without it a value could be set and never
   * unset: the diff below treated an empty box as an untouched one. The caller receives '' for that key and decides
   * what clearing means for its own endpoint (the service price sends null).
   */
  clearable?: string[];
}) {
  const init = () => Object.fromEntries(fields.map((f) => [f.key, f.value == null ? '' : String(f.value)]));
  const [open, setOpen] = useState(false);
  const [v, setV] = useState<Record<string, string>>(init);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  if (!open)
    return (
      <button
        type="button"
        style={small ? { fontSize: 12, padding: '4px 8px' } : undefined}
        onClick={() => {
          setV(init());
          setErr('');
          setReason('');
          setOpen(true);
        }}
      >
        {label ?? 'تعديل'}
      </button>
    );
  return (
    <span
      style={{
        display: 'inline-flex',
        flexDirection: 'column',
        gap: 4,
        border: '1px solid #1a7f5a',
        borderRadius: 8,
        padding: 8,
        margin: 4,
      }}
    >
      {fields.map((f) => (
        <label key={f.key} style={{ display: 'flex', flexDirection: 'column', fontSize: 12 }}>
          {f.label}
          {f.type === 'select' ? (
            <select aria-label={f.label} value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.value })}>
              {(f.options ?? []).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          ) : (
            <input
              aria-label={f.label}
              type={f.type === 'number' ? 'number' : 'text'}
              value={v[f.key]}
              onChange={(e) => setV({ ...v, [f.key]: e.target.value })}
              style={{ padding: 6 }}
            />
          )}
        </label>
      ))}
      {needReason && (
        <input
          aria-label="سبب التعديل"
          placeholder="سبب التعديل (5 حروف+)"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          style={{ padding: 6 }}
        />
      )}
      {err && <span style={{ color: '#b00', fontSize: 12 }}>{err}</span>}
      <span>
        <button
          type="button"
          onClick={() => {
            const changes: Record<string, string | number> = {};
            for (const f of fields) {
              const nv = v[f.key].trim();
              const ov = f.value == null ? '' : String(f.value);
              if (nv === ov) continue;
              if (nv === '') {
                if (clearable?.includes(f.key)) changes[f.key] = '';
                continue;
              }
              changes[f.key] = f.type === 'number' ? Number(nv) : nv;
            }
            if (!Object.keys(changes).length) {
              setErr('مفيش تغيير.');
              return;
            }
            if (needReason && reason.trim().length < 5) {
              setErr('اكتب سبب 5 حروف على الأقل.');
              return;
            }
            void onSave(changes, reason.trim()).then((m) => {
              if (m) setErr(m);
              else setOpen(false);
            });
          }}
        >
          حفظ
        </button>{' '}
        <button type="button" onClick={() => setOpen(false)}>
          إلغاء
        </button>
      </span>
    </span>
  );
}

export function parseWindows(text: string): { windows: Array<{ opensAt: string; closesAt: string; endsNextDay: boolean }>; error: string } {
  const windows: Array<{ opensAt: string; closesAt: string; endsNextDay: boolean }> = [];
  for (const part of text
    .split(/[،,]/)
    .map((p) => p.trim())
    .filter(Boolean)) {
    const m = /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})(\+1)?$/.exec(part);
    if (!m) return { windows: [], error: `اكتب الوقت بالشكل 09:00-14:00 (أو 08:00-01:00+1 لو بيفضل فاتح بعد نص الليل). لقيته: ${part}` };
    const [oh, om, ch, cm] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
    if (oh > 23 || ch > 23 || om > 59 || cm > 59) return { windows: [], error: `الوقت ${part} مش صحيح.` };
    const opensAt = `${String(oh).padStart(2, '0')}:${m[2]}`;
    const closesAt = `${String(ch).padStart(2, '0')}:${m[4]}`;
    if (closesAt === opensAt) return { windows: [], error: `وقت الفتح والإغلاق مش ممكن يكونوا نفس الحاجة (${part}).` };
    // Only an explicit +1 says the place stays open past midnight; anything else must close after it opens.
    const endsNextDay = m[5] === '+1';
    if (endsNextDay && closesAt > opensAt) return { windows: [], error: `لو كتبت +1 وقت الإغلاق لازم يكون قبل الفتح (${part}).` };
    if (!endsNextDay && closesAt < opensAt)
      return {
        windows: [],
        error: `وقت الإغلاق لازم يكون بعد الفتح (${part}). لو المكان بيفضل فاتح بعد نص الليل اكتب +1 بعد الوقت زي 08:00-01:00+1.`,
      };
    if (endsNextDay && windows.some((w) => w.endsNextDay)) return { windows: [], error: 'فترة واحدة بس في اليوم ممكن تعدي نص الليل.' };
    if (endsNextDay && windows.length) return { windows: [], error: 'الفترة اللي بتعدي نص الليل لازم تكون لوحدها في اليوم.' };
    windows.push({ opensAt, closesAt, endsNextDay });
  }
  return { windows, error: '' };
}

export function HoursBtn({ listing, onSaved, setMsg }: { listing: Listing; onSaved: () => void; setMsg: (m: string) => void }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [days, setDays] = useState<Array<{ closed: boolean; text: string }>>([]);
  function start() {
    setDays(
      Array.from({ length: 7 }, (_, i) => {
        const d = listing.hours?.days.find((x) => x.weekday === i);
        if (!d) return { closed: false, text: '' };
        if (d.closed) return { closed: true, text: '' };
        return { closed: false, text: d.windows.map((w) => `${w.opensAt}-${w.closesAt}${w.endsNextDay ? '+1' : ''}`).join(', ') };
      }),
    );
    setNote(listing.hours?.note ?? '');
    setReason('');
    setErr('');
    setOpen(true);
  }
  async function save() {
    if (reason.trim().length < 5) {
      setErr('اكتب سبب التعديل (5 حروف على الأقل).');
      return;
    }
    const payloadDays: Array<{
      weekday: number;
      closed: boolean;
      windows: Array<{ opensAt: string; closesAt: string; endsNextDay: boolean }>;
    }> = [];
    for (let i = 0; i < 7; i++) {
      const day = days[i];
      if (day.closed) {
        payloadDays.push({ weekday: i, closed: true, windows: [] });
        continue;
      }
      if (!day.text.trim()) continue;
      const parsed = parseWindows(day.text);
      if (parsed.error) {
        setErr(`${WEEKDAYS[i]}: ${parsed.error}`);
        return;
      }
      if (parsed.windows.length) payloadDays.push({ weekday: i, closed: false, windows: parsed.windows });
    }
    setBusy(true);
    const r = await api(`/manage/directory-listings/${listing.id}/hours`, 'PUT', {
      days: payloadDays,
      note: note.trim(),
      reason: reason.trim(),
    });
    setBusy(false);
    if (!r.ok) {
      setErr(errOf(r.data as Json));
      return;
    }
    setMsg(payloadDays.length ? 'اتحفظت مواعيد العمل.' : 'اتمسحت المواعيد، والصفحة هتقول إنها مش منشورة.');
    setOpen(false);
    onSaved();
  }
  if (!open)
    return (
      <button type="button" onClick={start}>
        {listing.hours ? 'المواعيد ✓' : 'المواعيد'}
      </button>
    );
  return (
    <span
      style={{
        display: 'inline-flex',
        flexDirection: 'column',
        gap: 6,
        border: '1px solid #1a7f5a',
        borderRadius: 8,
        padding: 8,
        margin: 4,
        minWidth: 280,
      }}
    >
      <strong style={{ fontSize: 13 }}>مواعيد العمل</strong>
      <span style={{ fontSize: 12, color: '#555' }}>
        كل يوم: وقت الفتح والإغلاق زي 09:00-14:00، وفترة تانية بعد فاصلة لو فيه. سيب اليوم فاضي لو المواعيد مش منشورة، وعلّم «مقفول» لو
        المكان بيقفل اليوم ده. لو بيفضل فاتح بعد نص الليل اكتب +1 بعد وقت الإغلاق زي 08:00-01:00+1.
      </span>
      {listing.hours?.checkedAt ? (
        <span style={{ fontSize: 12, color: '#555' }}>
          آخر مراجعة للمواعيد:{' '}
          {new Date(`${listing.hours.checkedAt}T12:00:00+02:00`).toLocaleDateString('ar-EG', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })}
        </span>
      ) : null}
      {WEEKDAYS.map((day, i) => (
        <span key={day} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <span style={{ width: 60, fontSize: 12 }}>{day}</span>
          <input
            aria-label={`مواعيد ${day}`}
            placeholder="09:00-14:00"
            dir="ltr"
            value={days[i]?.text ?? ''}
            disabled={days[i]?.closed}
            onChange={(e) => setDays(days.map((d, j) => (j === i ? { ...d, text: e.target.value } : d)))}
            style={{ padding: 6, flex: 1 }}
          />
          <label style={{ fontSize: 12, display: 'inline-flex', gap: 4, alignItems: 'center' }}>
            <input
              type="checkbox"
              checked={days[i]?.closed ?? false}
              onChange={(e) => setDays(days.map((d, j) => (j === i ? { closed: e.target.checked, text: '' } : d)))}
            />{' '}
            مقفول
          </label>
        </span>
      ))}
      <input
        aria-label="ملحوظة المواعيد"
        placeholder="ملحوظة تظهر تحت الجدول (اختياري)"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        style={{ padding: 6 }}
      />
      <input
        aria-label="سبب التعديل"
        placeholder="سبب التعديل (5 حروف على الأقل)"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        style={{ padding: 6 }}
      />
      {err && <span style={{ color: '#b00', fontSize: 12 }}>{err}</span>}
      <span>
        <button type="button" disabled={busy} onClick={() => void save()}>
          {busy ? 'جاري الحفظ...' : 'حفظ المواعيد'}
        </button>{' '}
        <button type="button" onClick={() => setOpen(false)}>
          إلغاء
        </button>
      </span>
    </span>
  );
}

export function parseMapLink(input: string): { latitude: number; longitude: number } | null {
  const t = decodeURIComponent(input.trim()).slice(0, 2048); // a link longer than this is not a real map link
  // Every repetition is bounded and no two quantifiers can match the same characters, so a pasted
  // hostile link cannot make this parsing super-linear (Sonar S8786).
  const pats = [
    /@(-?\d{1,3}\.\d{1,20}),(-?\d{1,3}\.\d{1,20})/,
    /!3d(-?\d{1,3}\.\d{1,20})!4d(-?\d{1,3}\.\d{1,20})/,
    /[?&](?:q|ll|query|center)=(-?\d{1,3}\.\d{1,20})[ ,]+(-?\d{1,3}\.\d{1,20})/,
    /mlat=(-?\d{1,3}\.\d{1,20})&mlon=(-?\d{1,3}\.\d{1,20})/,
    /^(-?\d{1,3}\.\d{1,20})[ ,]+(-?\d{1,3}\.\d{1,20})$/,
  ];
  for (const re of pats) {
    const m = re.exec(t);
    if (m) {
      const a = Number(m[1]);
      const b = Number(m[2]);
      if (Math.abs(a) <= 90 && Math.abs(b) <= 180) return { latitude: a, longitude: b };
    }
  }
  return null;
}

export function withLocation(c: Record<string, string | number>): { body: Record<string, string | number>; error: string } {
  const { mapUrl, ...rest } = c;
  const body: Record<string, string | number> = { ...rest };
  if (typeof mapUrl === 'string' && mapUrl) {
    const loc = parseMapLink(mapUrl);
    if (!loc)
      return {
        body,
        error:
          'مش قادر أقرا الموقع من اللينك. الصق لينك طويل من جوجل ماب (فيه @ وأرقام) أو اكتب الإحداثيات كده: 31.30,30.60. اللينكات المختصرة (goo.gl) مش بتشتغل.',
      };
    body.latitude = loc.latitude;
    body.longitude = loc.longitude;
  }
  return { body, error: '' };
}
