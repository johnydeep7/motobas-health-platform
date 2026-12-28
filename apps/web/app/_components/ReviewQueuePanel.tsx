'use client';

import { useCallback, useEffect, useState } from 'react';
import { PlaceName } from '../_lib/place-name';
import { formatPrice } from '../_lib/facility';

type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: unknown }>;

type Hour = { weekday: number; opensAt: string; closesAt: string };
type Payload = {
  organization?: { name?: string; type?: string; description?: string | null; logoUrl?: string | null };
  branch?: {
    name?: string;
    addressLine?: string;
    phone?: string | null;
    directions?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    hours?: Hour[];
  };
  services?: Array<{
    id?: string;
    nameAr?: string;
    category?: string;
    price?: number | null;
    durationMinutes?: number | null;
    isActive?: boolean;
  }>;
};
type Live = {
  organization: { name: string; type: string; description: string | null; logoUrl: string | null };
  branch: {
    name: string;
    addressLine: string;
    phone: string | null;
    directions: string | null;
    latitude: number | null;
    longitude: number | null;
    hours: Hour[];
  };
  services: Array<{
    id: string;
    nameAr: string;
    category: string;
    price: number | null;
    durationMinutes: number | null;
    isActive: boolean;
  }>;
};
type Row = {
  id: string;
  status: string;
  payload: Payload;
  adminPayload: Payload | null;
  note: string | null;
  decisionReason: string | null;
  createdAt: string;
  decidedAt: string | null;
  organization: { name: string; type: string };
  branch: { name: string; addressLine: string };
  live: Live | null;
};

const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const TYPES: Record<string, string> = {
  CLINIC: 'عيادة',
  INDIVIDUAL_PRACTICE: 'عيادة فردية',
  LABORATORY: 'معمل',
  RADIOLOGY: 'أشعة',
  PHARMACY: 'صيدلية',
  HOSPITAL: 'مستشفى',
  MEDICAL_COMPLEX: 'مجمع طبي',
  OPTICS: 'نظارات',
  MEDICAL_SUPPLIES: 'مستلزمات طبية',
};
const STATUS_AR: Record<string, string> = { PENDING: 'مستني المراجعة', APPROVED: 'اتوافق عليه', REJECTED: 'مرفوض' };

const hoursText = (hours: Hour[] | undefined) =>
  hours && hours.length ? hours.map((h) => `${DAYS[h.weekday]} ${h.opensAt}–${h.closesAt}`).join(' · ') : 'مفيش مواعيد مسجلة';

const asText = (value: unknown) => (value === null || value === undefined || value === '' ? '—' : String(value));

/** One line of the before-and-after: what patients see today, and what the facility asked for. */
type Line = { path: string; label: string; live: string; proposed: string; editable: 'text' | 'number' | null };

function lines(row: Row): Line[] {
  const live = row.live;
  const p = row.payload;
  const out: Line[] = [];
  const add = (path: string, label: string, liveValue: unknown, proposedValue: unknown, editable: Line['editable']) => {
    if (proposedValue === undefined) return;
    const proposed =
      typeof proposedValue === 'string' || typeof proposedValue === 'number' || proposedValue === null
        ? asText(proposedValue)
        : String(proposedValue);
    const now = asText(liveValue);
    if (now === proposed) return;
    out.push({ path, label, live: now, proposed, editable });
  };
  add('organization.name', 'اسم المنشأة', live?.organization.name, p.organization?.name, 'text');
  add(
    'organization.type',
    'النوع',
    live ? (TYPES[live.organization.type] ?? live.organization.type) : undefined,
    p.organization?.type ? (TYPES[p.organization.type] ?? p.organization.type) : undefined,
    null,
  );
  add('organization.description', 'التعريف', live?.organization.description, p.organization?.description, 'text');
  add('organization.logoUrl', 'اللوجو', live?.organization.logoUrl, p.organization?.logoUrl, 'text');
  add('branch.name', 'اسم الفرع', live?.branch.name, p.branch?.name, 'text');
  add('branch.addressLine', 'العنوان', live?.branch.addressLine, p.branch?.addressLine, 'text');
  add('branch.phone', 'التليفون', live?.branch.phone, p.branch?.phone, 'text');
  add('branch.directions', 'علامة مميزة', live?.branch.directions, p.branch?.directions, 'text');
  add('branch.latitude', 'خط العرض', live?.branch.latitude, p.branch?.latitude, 'number');
  add('branch.longitude', 'خط الطول', live?.branch.longitude, p.branch?.longitude, 'number');
  if (p.branch?.hours !== undefined) {
    const now = hoursText(live?.branch.hours);
    const proposed = hoursText(p.branch.hours);
    if (now !== proposed) out.push({ path: 'branch.hours', label: 'المواعيد', live: now, proposed, editable: null });
  }
  return out;
}

/**
 * What facilities sent about themselves, and the owner's decision. Every row shows what patients see today beside what
 * the facility asked for, field by field. He can correct a field before approving, and approving is the only thing that
 * publishes; rejecting keeps the page exactly as it is and tells the facility why.
 */
export default function ReviewQueuePanel({ call }: { call: Call }) {
  const [status, setStatus] = useState('PENDING');
  const [rows, setRows] = useState<Row[]>([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const r = await call(`/manage/profile-submissions?status=${status}`, 'GET', undefined, signal);
      if (signal?.aborted) return;
      if (r.ok) setRows((r.data as { items?: Row[] }).items ?? []);
    },
    [call, status],
  );
  // The panel is mounted and dropped as the reviewer moves between sections: its read goes with it.
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function decide(row: Row, decision: 'approve' | 'reject', reason: string) {
    setBusy(row.id);
    setMsg('');
    const r = await call(`/manage/profile-submissions/${row.id}/${decision}`, 'POST', { reason: reason.trim() || undefined });
    setBusy('');
    if (!r.ok) {
      setMsg(decision === 'approve' ? 'مقدرناش نوافق.' : 'مقدرناش نرفض.');
      return;
    }
    setMsg(decision === 'approve' ? `اتوافق على طلب ${row.organization.name} واتنشر على صفحته.` : 'اترفض الطلب، وصفحة المكان زي ما هي.');
    await load();
  }

  return (
    <div>
      <h2>طلبات تعديل المنشآت</h2>
      <p className="hint">
        المنشآت بتبعت بياناتها هنا بدل ما تنشرها بنفسها. كل صف بيعرض اللي المرضى شايفينه دلوقتي جنب اللي المنشأة طلبته. تقدر تعدّل أي خانة
        قبل الموافقة، والموافقة هي اللي بتنشر.
      </p>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
        <label>
          الحالة{' '}
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="PENDING">مستني المراجعة</option>
            <option value="APPROVED">اتوافق عليه</option>
            <option value="REJECTED">مرفوض</option>
            <option value="ALL">الكل</option>
          </select>
        </label>
        <span className="note">{rows.length} طلب</span>
      </div>
      {msg && (
        <p className="manage-message" role="status">
          {msg}
        </p>
      )}
      {!rows.length && <p className="manage-message">مفيش طلبات في الحالة دي.</p>}
      <div className="results-list">
        {rows.map((row) => (
          <ReviewRow key={row.id} row={row} call={call} busy={busy === row.id} onDecide={decide} setMsg={setMsg} />
        ))}
      </div>
    </div>
  );
}

function ReviewRow({
  row,
  call,
  busy,
  onDecide,
  setMsg,
}: {
  row: Row;
  call: Call;
  busy: boolean;
  onDecide: (row: Row, decision: 'approve' | 'reject', reason: string) => Promise<void>;
  setMsg: (m: string) => void;
}) {
  const list = lines(row);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const payload = row.adminPayload ?? row.payload;
  const corrected = row.adminPayload !== null;

  /** Writes the owner's edits into a copy of the payload and sends it as the corrected version. */
  async function saveCorrections() {
    const next: Payload = JSON.parse(JSON.stringify(payload));
    for (const [path, value] of Object.entries(edits)) {
      const [group, field] = path.split('.') as [keyof Payload, string];
      if (group === 'branch' || group === 'organization') {
        const target = (next[group] ??= {}) as Record<string, unknown>;
        target[field] =
          field === 'latitude' || field === 'longitude' ? (value.trim() === '' ? null : Number(value)) : value.trim() === '' ? null : value;
      }
    }
    setSaving(true);
    setMsg('');
    const r = await call(`/manage/profile-submissions/${row.id}`, 'PATCH', next);
    setSaving(false);
    if (!r.ok) {
      setMsg('مقدرناش نحفظ التعديل.');
      return;
    }
    setMsg('اتحفظ تعديلك على الطلب. الموافقة بعد كده هتنشر النسخة المعدّلة.');
  }

  return (
    <article className="result-card" data-review-row>
      <h2 style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <PlaceName name={row.organization.name} />
        <span className="result-type">
          {TYPES[row.organization.type] ?? row.organization.type} · {row.branch.name}
        </span>
        <span className={`switch-state ${row.status === 'PENDING' ? 'off' : 'on'}`}>{STATUS_AR[row.status] ?? row.status}</span>
        {corrected && <span className="ad-mark">فيه تعديل من الإدارة</span>}
      </h2>
      <p className="hint">
        اتبعت في {new Date(row.createdAt).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' })}
      </p>
      {row.note && <p>كلمة المنشأة: «{row.note}»</p>}
      {row.decisionReason && row.status !== 'PENDING' && <p className="hint">قرارك: {row.decisionReason}</p>}

      {list.length ? (
        <table className="review-table table-pairs">
          <thead>
            <tr>
              <th>الخانة</th>
              <th>ظاهر دلوقتي</th>
              <th>اللي المنشأة طلبته</th>
              <th>تعديلك قبل الموافقة</th>
            </tr>
          </thead>
          <tbody>
            {list.map((line) => (
              <tr key={line.path} data-review-line={line.path}>
                <th scope="row">{line.label}</th>
                <td data-label="ظاهر دلوقتي">{line.live}</td>
                <td className="review-new" data-label="اللي المنشأة طلبته">
                  {line.proposed}
                </td>
                <td data-label="تعديلك قبل الموافقة">
                  {line.editable ? (
                    <input
                      aria-label={`تعديل ${line.label}`}
                      type={line.editable === 'number' ? 'number' : 'text'}
                      step={line.editable === 'number' ? '0.000001' : undefined}
                      value={edits[line.path] ?? line.proposed}
                      onChange={(e) => setEdits({ ...edits, [line.path]: e.target.value })}
                    />
                  ) : (
                    <span className="hint">مش قابل للتعديل من هنا</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="hint">الطلب مفيش فيه تغيير على البيانات الحالية.</p>
      )}

      {(payload.services ?? []).length > 0 && (
        <div>
          <h3 style={{ fontSize: 16, marginBottom: 4 }}>الخدمات والأسعار المطلوبة</h3>
          <ul className="review-services">
            {(payload.services ?? []).map((s, i) => (
              <li key={s.id ?? `new-${i}`}>
                {s.nameAr ?? 'خدمة موجودة'} · {s.price === null || s.price === undefined ? 'السعر مش مسجل' : formatPrice(s.price, 'EGP')}
                {s.durationMinutes ? ` · ${s.durationMinutes} دقيقة` : ''}
                {s.id ? '' : ' · خدمة جديدة'}
              </li>
            ))}
          </ul>
        </div>
      )}

      {row.status === 'PENDING' && (
        <>
          {Object.keys(edits).length > 0 && (
            <button type="button" onClick={() => void saveCorrections()} disabled={saving}>
              {saving ? 'جاري الحفظ...' : 'احفظ تعديلي على الطلب'}
            </button>
          )}
          <div className="result-meta" style={{ flexWrap: 'wrap' }}>
            <input
              aria-label="سبب الرفض أو ملاحظة"
              placeholder="سبب الرفض (مطلوب للرفض)"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              style={{ padding: 6, flex: 1, minWidth: 220 }}
            />
            <button type="button" disabled={busy} onClick={() => void onDecide(row, 'approve', reason)}>
              {busy ? '...' : 'وافق وانشر'}
            </button>
            <button
              type="button"
              className="danger-button"
              disabled={busy || reason.trim().length < 5}
              onClick={() => void onDecide(row, 'reject', reason)}
            >
              ارفض
            </button>
          </div>
        </>
      )}
    </article>
  );
}
