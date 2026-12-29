'use client';

import { useCallback, useEffect, useState } from 'react';
import { arabicDateTime } from '../_lib/digits';
import { whatsappTo } from '../_lib/clinic';
import { formatPrice } from '../_lib/facility';
import { useConfirm } from '../_lib/use-confirm';
import {
  LAB_MOVE_AR,
  LAB_QUEUES,
  canMoveLabOrder,
  labOrderStatusLabel,
  sampleLabel,
  turnaroundLabel,
  type LabOrderStatus,
} from '@motobas/contracts';

type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: unknown }>;

type LabTest = {
  id: string;
  nameAr: string;
  price: number | null;
  currency: string;
  sampleType: string | null;
  turnaroundHours: number | null;
};

type LabOrderItem = { id: string; nameAr: string; price: number | null; sampleType: string | null; turnaroundHours: number | null };

type LabOrder = {
  id: string;
  reference: string;
  patientName: string;
  patientPhone: string;
  note: string | null;
  status: string;
  source: string;
  totalPrice: number | null;
  currency: string;
  createdAt: string;
  items: LabOrderItem[];
};

type Queue = Extract<LabOrderStatus, 'REQUESTED' | 'IN_PROGRESS' | 'READY'>;

/**
 * «المعمل»: one queue at a time, and the one move that takes a request to the next one.
 *
 * The lab's work is three lists, and a request moves through them in one direction: a request arrives, the sample is
 * taken and the result is made, the result is ready, the patient takes it. So the screen shows the queue the tab named,
 * the button that moves a request forward, and nothing that could move it backwards — the states and the legal moves
 * come from the contracts package, which is the same list the API refuses on.
 *
 * A walk-in is taken here too: the desk types the name, the number and the tests, and the request lands in the same
 * incoming queue as one the site sent. The only difference the lab sees is a small «من الموقع» or «من المكتب» tag.
 */
export default function LabOrdersPanel({
  call,
  organizationId,
  branchId,
  queue,
  onCounts,
}: {
  call: Call;
  organizationId: string;
  branchId: string;
  queue: Queue;
  /** The three numbers, handed up so the navigation can badge a queue without reading it again. */
  onCounts?: (counts: Record<string, number>) => void;
}) {
  const base = `/organizations/${organizationId}/branches/${branchId}/lab`;
  const [orders, setOrders] = useState<LabOrder[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({ REQUESTED: 0, IN_PROGRESS: 0, READY: 0 });
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const [taking, setTaking] = useState(false);
  const [tests, setTests] = useState<LabTest[]>([]);
  const [form, setForm] = useState({ patientName: '', patientPhone: '', note: '' });
  const [picked, setPicked] = useState<string[]>([]);
  const { confirm, dialog } = useConfirm();

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const r = await call(`${base}/orders?status=${queue}`, 'GET', undefined, signal);
      if (signal?.aborted) return;
      if (!r.ok) {
        setMsg('مقدرناش نحمّل طلبات المعمل.');
        setOrders([]);
        return;
      }
      const data = r.data as { orders: LabOrder[]; counts: Record<string, number> };
      setOrders(data.orders);
      setCounts(data.counts);
      onCounts?.(data.counts);
    },
    // onCounts is the page's own setter; it is stable enough and re-running on it would reload the queue on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [base, queue],
  );

  useEffect(() => {
    const controller = new AbortController();
    setOrders(null);
    setMsg('');
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  /** The catalogue the walk-in form offers: the lab's own visible tests, the same ones its page shows. */
  const openDeskForm = useCallback(async () => {
    setTaking(true);
    setMsg('');
    const r = await call(`${base}/catalog`, 'GET');
    if (r.ok) setTests((r.data as LabTest[]) ?? []);
    else setMsg('مقدرناش نقرا كتالوج التحاليل.');
  }, [base, call]);

  async function takeRequest() {
    setMsg('');
    if (form.patientName.trim().length < 2) {
      setMsg('اكتب اسم صاحب الطلب.');
      return;
    }
    if (!form.patientPhone.trim()) {
      setMsg('اكتب رقم الموبايل عشان المعمل يقدر يبلغ بالنتيجة.');
      return;
    }
    if (!picked.length) {
      setMsg('اختار تحليل واحد على الأقل.');
      return;
    }
    setBusy('take');
    const r = await call(`${base}/orders`, 'POST', {
      patientName: form.patientName.trim(),
      patientPhone: form.patientPhone.trim(),
      itemIds: picked,
      ...(form.note.trim() ? { note: form.note.trim() } : {}),
    });
    setBusy('');
    if (!r.ok) {
      const data = r.data as { messageAr?: string; message?: string } | null;
      setMsg(data?.messageAr ?? data?.message ?? 'مقدرناش نسجل الطلب.');
      return;
    }
    setForm({ patientName: '', patientPhone: '', note: '' });
    setPicked([]);
    setTaking(false);
    setMsg(`اتسجل الطلب برقم ${(r.data as { reference: string }).reference}.`);
    void load();
  }

  async function move(order: LabOrder, to: string, reason?: string) {
    setMsg('');
    setBusy(order.id);
    const r = await call(`${base}/orders/${order.id}`, 'PATCH', { status: to, ...(reason ? { reason } : {}) });
    setBusy('');
    if (!r.ok) {
      setMsg(r.status === 409 ? 'الطلب اتغير من جهاز تاني. حدّث الصفحة وشوف آخر حالة.' : 'مقدرناش نغيّر حالة الطلب.');
      void load();
      return;
    }
    void load();
  }

  const empty = {
    REQUESTED: {
      title: 'مفيش طلبات جديدة',
      body: 'أول ما حد يبعت طلب من صفحة المعمل، أو تسجّل طلب لعيّنة جاية بنفسها، هيظهر هنا.',
    },
    IN_PROGRESS: {
      title: 'مفيش شغل مفتوح',
      body: 'الطلب اللي تبدأ فيه من «طلبات واردة» بيتنقل هنا لحد ما النتيجة تخلص.',
    },
    READY: {
      title: 'مفيش نتائج مستنية التسليم',
      body: 'النتيجة اللي تخلص من «شغال عليها» بتظهر هنا، وتفضل لحد ما تتسلم وتتعلّم «اتسلّمت».',
    },
  }[queue];

  return (
    <section className="manage-panel lab-orders" data-lab-queue={queue}>
      <div className="lab-queue-head">
        <h2>{LAB_QUEUES.find((q) => q.key === queue)?.label}</h2>
        <p className="note">{LAB_QUEUES.find((q) => q.key === queue)?.hint}</p>
        <div className="lab-queue-counts" aria-label="عدد الطلبات في كل طابور">
          {LAB_QUEUES.map((q) => (
            <span key={q.key} className={`member-tag${q.key === queue ? ' is-current' : ''}`} data-lab-count={q.key}>
              {q.label}: {counts[q.key] ?? 0}
            </span>
          ))}
        </div>
        {queue === 'REQUESTED' && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-expanded={taking}
            onClick={() => (taking ? setTaking(false) : void openDeskForm())}
          >
            {taking ? 'إغلاق' : 'طلب جديد من المكتب'}
          </button>
        )}
      </div>

      {taking && (
        <div className="lab-take-form" data-lab-take>
          <p className="note">لعيّنة جاية المعمل بنفسها: اكتب الاسم والرقم، واختار التحاليل المطلوبة.</p>
          <label>
            الاسم
            <input value={form.patientName} onChange={(e) => setForm({ ...form, patientName: e.target.value })} maxLength={160} />
          </label>
          <label>
            الموبايل
            <input
              value={form.patientPhone}
              onChange={(e) => setForm({ ...form, patientPhone: e.target.value })}
              inputMode="tel"
              dir="ltr"
              placeholder="01012345678"
            />
          </label>
          <fieldset className="lab-test-picker">
            <legend>التحاليل</legend>
            {tests.length ? (
              tests.map((t) => (
                <label key={t.id} className="lab-test-choice">
                  <input
                    type="checkbox"
                    checked={picked.includes(t.id)}
                    onChange={() => setPicked((cur) => (cur.includes(t.id) ? cur.filter((x) => x !== t.id) : [...cur, t.id]))}
                  />
                  <span>{t.nameAr}</span>
                  <span className="note">
                    {formatPrice(t.price, t.currency)} · {sampleLabel(t.sampleType)} · {turnaroundLabel(t.turnaroundHours)}
                  </span>
                </label>
              ))
            ) : (
              <p className="note">الكتالوج فاضي. ضيف التحاليل وأسعارها من «التحاليل والأسعار» الأول، وبعدها تقدر تسجّل طلبات من هنا.</p>
            )}
          </fieldset>
          <label>
            ملاحظات (اختياري)
            <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} maxLength={500} />
          </label>
          <button type="button" className="btn btn-primary" disabled={busy === 'take'} onClick={() => void takeRequest()}>
            {busy === 'take' ? 'بيسجل…' : 'سجّل الطلب'}
          </button>
        </div>
      )}

      {msg && <p className="manage-message">{msg}</p>}

      {orders === null ? (
        <div aria-busy="true" role="status" aria-label="جاري تحميل الطلبات">
          {[0, 1].map((i) => (
            <article className="card" key={i}>
              <span className="skeleton-line is-mid" />
              <span className="skeleton-line is-short" style={{ marginTop: 10 }} />
            </article>
          ))}
        </div>
      ) : orders.length ? (
        <div className="results-list">
          {orders.map((o) => (
            <article className="card lab-order-card" key={o.id} data-lab-order={o.id}>
              <div className="booking-head">
                <strong>{o.patientName}</strong>
                <span className="member-tag">{labOrderStatusLabel(o.status)}</span>
                <span className="member-tag">{o.source === 'DESK' ? 'من المكتب' : 'من الموقع'}</span>
              </div>
              <div className="booking-lines">
                <p className="note ltr-inline" dir="ltr">
                  {o.patientPhone} · {o.reference}
                </p>
                <p className="note">وصل: {arabicDateTime(o.createdAt)}</p>
                <ul className="lab-order-tests">
                  {o.items.map((item) => (
                    <li key={item.id}>
                      {item.nameAr}
                      <span className="note">
                        {' '}
                        · {sampleLabel(item.sampleType)} · {turnaroundLabel(item.turnaroundHours)} · {formatPrice(item.price, o.currency)}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="note">
                  {o.totalPrice === null
                    ? 'السعر عند المعمل (فيه تحليل من غير سعر مسجّل).'
                    : `الإجمالي: ${formatPrice(o.totalPrice, o.currency)}`}
                </p>
                {o.note && <p className="note">ملاحظة: {o.note}</p>}
              </div>
              <div className="inline-actions">
                <a
                  className="chip"
                  href={whatsappTo(o.patientPhone, `طلب تحليل ${o.reference}: النتيجة ${labOrderStatusLabel(o.status)}.`)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  واتساب لصاحب الطلب
                </a>
                {(['IN_PROGRESS', 'READY', 'DELIVERED'] as const)
                  .filter((to) => canMoveLabOrder(o.status, to))
                  .map((to) => (
                    <button key={to} type="button" disabled={busy === o.id} onClick={() => void move(o, to)}>
                      {LAB_MOVE_AR[to]}
                    </button>
                  ))}
                {canMoveLabOrder(o.status, 'CANCELLED') && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm btn-logout"
                    disabled={busy === o.id}
                    onClick={() =>
                      confirm({
                        title: `إلغاء طلب ${o.patientName}؟`,
                        description: 'الطلب هيخرج من الطابور، وصاحب الطلب محتاج يعرف إنه اتلغى.',
                        confirmLabel: 'أيوة، الغيه',
                        cancelLabel: 'سيبها',
                        danger: true,
                        onConfirm: () => move(o, 'CANCELLED', 'اتلغى من شاشة المعمل'),
                      })
                    }
                  >
                    إلغاء
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-state" role="status">
          <h2>{empty.title}</h2>
          <p>{empty.body}</p>
        </div>
      )}
      {dialog}
    </section>
  );
}
