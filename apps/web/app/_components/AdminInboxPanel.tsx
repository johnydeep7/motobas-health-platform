'use client';

import { useCallback, useEffect, useState } from 'react';
import { DeleteBtn } from '../admin/manage/shared';

/**
 * The owner's inbox: every message from /contact and every request from /partner, in one list he can read and act on.
 *
 * The forms are public and the inbox is private: nothing here is emailed anywhere, so the panel is the record. Each row
 * carries the whole message, the phone to call, the kind of partner or problem it is (so he can decide who to call
 * first) and his own note, and every change of status is written to the audit log.
 */
type Row = {
  id: string;
  reference: string;
  kind: 'CONTACT' | 'PARTNER';
  name: string;
  phone: string;
  city: string | null;
  partnerType: string | null;
  topic: string | null;
  message: string;
  status: string;
  adminNote: string | null;
  spamScore: number;
  spamReason: string | null;
  readAt: string | null;
  answeredAt: string | null;
  createdAt: string;
};
type Counts = { byStatus: Record<string, number>; byKind: Record<string, number>; new: number };
type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: unknown }>;

const PARTNER: Record<string, string> = {
  CLINIC: 'عيادة',
  LAB: 'معمل',
  PHARMACY: 'صيدلية',
  RADIOLOGY: 'مركز أشعة',
  MARKETING: 'شريك تسويقي',
  OTHER: 'غير ذلك',
};
const TOPIC: Record<string, string> = {
  BOOKING: 'مشكلة في حجز',
  CLINIC_ACCOUNT: 'حساب عيادة أو معمل',
  DIRECTORY_DATA: 'معلومة غلط في مكان',
  PAYMENT: 'دفع أو استرجاع',
  OTHER: 'حاجة تانية',
};
const STATUS: Record<string, string> = {
  NEW: 'جديد',
  READ: 'مقروء',
  ANSWERED: 'تم الرد',
  CLOSED: 'مقفول',
  SPAM: 'سبام',
  ARCHIVED: 'مؤرشف',
};

const when = (iso: string) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'short', timeStyle: 'short' }).format(date);
};

export default function AdminInboxPanel({ call }: { call: Call }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [counts, setCounts] = useState<Counts>({ byStatus: {}, byKind: {}, new: 0 });
  const [kind, setKind] = useState('');
  // Opening on «جديد» hid every message the moment it was read, so the inbox looked empty above four real messages.
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(true);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [noteFor, setNoteFor] = useState<string | null>(null);
  // A message that was just deleted stays for the length of one fade, so the row leaves instead of the list blinking
  // away under the hand that deleted it.
  const [leaving, setLeaving] = useState<string[]>([]);
  const [note, setNote] = useState('');

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setBusy(true);
      setErr('');
      const query = new URLSearchParams();
      if (kind) query.set('kind', kind);
      if (status) query.set('status', status);
      if (q.trim()) query.set('q', q.trim());
      const r = await call(`/manage/inbox${query.size ? `?${query.toString()}` : ''}`, 'GET', undefined, signal);
      if (signal?.aborted) return;
      setBusy(false);
      if (!r.ok) {
        setErr('مقدرتش أجيب الرسائل. جرّب تحديث الصفحة.');
        return;
      }
      const data = r.data as { items?: Row[]; counts?: Counts };
      setRows(data.items ?? []);
      if (data.counts) setCounts(data.counts);
    },
    [call, kind, status, q],
  );

  // The desk moves between panels all day, so this one is unmounted often and its read can still be in flight.
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function setRowStatus(row: Row, next: string) {
    setMsg('');
    setErr('');
    const r = await call(`/manage/inbox/${row.id}/status`, 'POST', { status: next });
    if (!r.ok) {
      setErr('التغيير ما اتحفظش. جرّب تاني.');
      return;
    }
    setMsg(`الرسالة ${row.reference} بقت «${STATUS[next] ?? next}».`);
    await load();
  }

  async function saveNote(row: Row) {
    if (note.trim().length < 2) {
      setErr('اكتب ملاحظة أول.');
      return;
    }
    const r = await call(`/manage/inbox/${row.id}/note`, 'POST', { note: note.trim() });
    if (!r.ok) {
      setErr('الملاحظة ما اتحفظتش. جرّب تاني.');
      return;
    }
    setNoteFor(null);
    setNote('');
    setMsg('الملاحظة اتحفظت.');
    await load();
  }

  const total = Object.values(counts.byKind).reduce((sum, n) => sum + n, 0);

  return (
    <div>
      <div className="section-heading">
        <h2>الرسائل والطلبات</h2>
        <span>
          {total} رسالة، منهم {counts.new} لسه جديد
        </span>
      </div>

      <div className="staff-tools" role="group" aria-label="فلاتر الرسائل">
        <select aria-label="النوع" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">الكل ({total})</option>
          <option value="CONTACT">تواصل ودعم ({counts.byKind.CONTACT ?? 0})</option>
          <option value="PARTNER">طلبات شراكة ({counts.byKind.PARTNER ?? 0})</option>
        </select>
        <select aria-label="الحالة" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">كل الحالات</option>
          {Object.entries(STATUS).map(([key, label]) => (
            <option key={key} value={key}>
              {label} ({counts.byStatus[key] ?? 0})
            </option>
          ))}
        </select>
        <input
          aria-label="بحث"
          placeholder="اسم، رقم، أو كلمة من الرسالة"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={{ minHeight: 46, padding: '8px 12px', borderRadius: 12, border: '1.5px solid #cfdcd6', font: 'inherit' }}
        />
        <button type="button" onClick={() => void load()}>
          تحديث
        </button>
      </div>

      {msg && (
        <p className="manage-message" role="status">
          {msg}
        </p>
      )}
      {err && (
        <p className="manage-message" role="alert" style={{ borderColor: '#a83232', background: '#fdeaea' }}>
          {err}
        </p>
      )}
      {busy && <p className="hint">جاري التحميل...</p>}
      {/* An empty list only means "nothing waiting" when the read succeeded; a failed read says so above. */}
      {!busy && !err && rows.length === 0 && <p className="empty-state">مفيش رسائل في الفلتر ده.</p>}

      <div className="facility-admin-list">
        {rows.map((row) => (
          <article className={`facility-admin-row${leaving.includes(row.id) ? ' is-leaving' : ''}`} key={row.id}>
            <div className="facility-row-main">
              <strong>{row.name}</strong>
              <span className="facility-badge">{row.kind === 'PARTNER' ? 'شريك' : 'تواصل'}</span>
              <span className="facility-badge ok">{STATUS[row.status] ?? row.status}</span>
              <a href={`tel:${row.phone}`} dir="ltr">
                {row.phone}
              </a>
              {row.city && <span>· {row.city}</span>}
              <span className="hint" style={{ marginInlineStart: 'auto' }}>
                {when(row.createdAt)}
              </span>
            </div>

            <p className="hint" style={{ margin: '4px 0' }}>
              {row.kind === 'PARTNER'
                ? `النوع: ${PARTNER[row.partnerType ?? 'OTHER'] ?? 'غير ذلك'}`
                : `الموضوع: ${TOPIC[row.topic ?? 'OTHER'] ?? 'حاجة تانية'}`}
              {' · '}رقم المتابعة <span dir="ltr">{row.reference}</span>
            </p>

            <p style={{ whiteSpace: 'pre-wrap', margin: '6px 0' }}>{row.message}</p>

            {row.adminNote && <p className="hint">ملاحظتك: {row.adminNote}</p>}
            {row.status === 'SPAM' && row.spamReason && <p className="hint">اتحسبت سبام: {row.spamReason}</p>}

            <div className="facility-row-actions">
              {row.status !== 'READ' && row.status !== 'ANSWERED' && (
                <button type="button" onClick={() => void setRowStatus(row, 'READ')}>
                  قرأتها
                </button>
              )}
              {row.status !== 'ANSWERED' && (
                <button type="button" onClick={() => void setRowStatus(row, 'ANSWERED')}>
                  تم الرد
                </button>
              )}
              {row.status !== 'CLOSED' && (
                <button type="button" onClick={() => void setRowStatus(row, 'CLOSED')}>
                  اقفلها
                </button>
              )}
              {row.status !== 'ARCHIVED' && (
                <button type="button" onClick={() => void setRowStatus(row, 'ARCHIVED')}>
                  أرشفها
                </button>
              )}
              {row.status === 'ARCHIVED' && (
                <button type="button" onClick={() => void setRowStatus(row, 'NEW')}>
                  رجّعها للوارد
                </button>
              )}
              {row.status !== 'SPAM' && (
                <button type="button" onClick={() => void setRowStatus(row, 'SPAM')}>
                  سبام
                </button>
              )}
              {row.status === 'SPAM' && (
                <button type="button" onClick={() => void setRowStatus(row, 'NEW')}>
                  رجّعها للوارد
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setNoteFor(noteFor === row.id ? null : row.id);
                  setNote(row.adminNote ?? '');
                }}
              >
                {noteFor === row.id ? 'إلغاء الملاحظة' : 'ملاحظة'}
              </button>
              <a href={`https://wa.me/${row.phone.replace(/^\+/, '')}`} target="_blank" rel="noopener noreferrer">
                واتساب
              </a>
              {/* Deleting is for a person who asked for their message to be removed. It cannot be undone, so the tracking
              number has to be typed, and the audit log records that it happened without keeping what it said. */}
              <DeleteBtn
                small
                name={row.reference}
                onDelete={async (reason) => {
                  const r = await call(`/manage/inbox/${row.id}`, 'DELETE', { confirmReference: row.reference, reason });
                  if (!r.ok) return 'الرسالة ما اتحذفتش. جرّب تاني.';
                  setMsg(`الرسالة ${row.reference} اتحذفت نهائي.`);
                  setLeaving((prev) => [...prev, row.id]);
                  // The row fades first, then the list is read again without it.
                  await new Promise((done) => window.setTimeout(done, 180));
                  await load();
                  return '';
                }}
              />
            </div>

            {noteFor === row.id && (
              <div className="facility-add">
                <input
                  aria-label="ملاحظتك"
                  placeholder="مثال: اتصلت، قال هيبعت الأوراق بكرة"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
                <button type="button" onClick={() => void saveNote(row)}>
                  احفظ الملاحظة
                </button>
              </div>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}
