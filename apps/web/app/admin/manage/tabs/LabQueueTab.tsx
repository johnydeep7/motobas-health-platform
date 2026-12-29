'use client';

import { useCallback, useEffect, useState } from 'react';
import { errOf } from '../shared';
import { api } from '../shared';
import { formatPrice } from '../../../_lib/facility';
import { arabicDateTime } from '../../../_lib/digits';
import { useConfirm } from '../../../_lib/use-confirm';
import { LAB_MOVE_AR, LAB_QUEUES, canMoveLabOrder, labOrderStatusLabel, sampleLabel, turnaroundLabel } from '@motobas/contracts';
import BranchPicker from './BranchPicker';
import type { PickedBranch } from './BranchPicker';
import type { Json } from '../types';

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

type Queue = (typeof LAB_QUEUES)[number]['key'];

const MOVES = ['IN_PROGRESS', 'READY', 'DELIVERED', 'CANCELLED'] as const;

/**
 * «طوابير المعمل»: the three queues a lab works through, from the panel.
 *
 * This screen exists for one call: a lab phones because it cannot find a request. Until now the panel could only read
 * the queues, so the answer was «هو عندك، بس في الطابور التاني» and the lab still had to move it. Now the move happens
 * here, on the same rules the lab's own screen uses: the state machine in the contracts package, and never backwards.
 *
 * A move is a change to a patient's request, so it asks first, and the log keeps who moved it and when. The three
 * queues are read in one call, which is also how the counts on the headings stay the same numbers the lists hold.
 */
export function LabQueueTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [picked, setPicked] = useState<PickedBranch | null>(null);
  const [orders, setOrders] = useState<LabOrder[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState('');
  const { confirm, dialog } = useConfirm();

  const load = useCallback(async () => {
    if (!picked) return;
    const r = await api(`/manage/branches/${picked.id}/lab/orders`);
    if (!r.ok) {
      setOrders([]);
      setCounts({});
      setMsg('مقدرناش نحمّل طوابير المعمل.');
      return;
    }
    const data = r.data as { orders?: LabOrder[]; counts?: Record<string, number> };
    setOrders(data.orders ?? []);
    setCounts(data.counts ?? {});
  }, [picked, setMsg]);

  useEffect(() => {
    setOrders(null);
    void load();
  }, [load]);

  /** One move, asked first: the question names the request and where it is going, so a wrong row is caught before it moves. */
  function ask(order: LabOrder, to: string) {
    const queue = LAB_QUEUES.find((q) => q.key === to)?.label ?? labOrderStatusLabel(to);
    confirm({
      title: `تحريك طلب ${order.patientName} لـ«${queue}»؟`,
      description: `الطلب ${order.reference} هيتنقل من «${labOrderStatusLabel(order.status)}». الحركة بتتسجل في سجل الإدارة باسمك، ومفيش رجوع لورا.`,
      confirmLabel: 'أيوة، حرّكها',
      cancelLabel: 'سيبها',
      danger: to === 'CANCELLED',
      onConfirm: () => move(order, to),
    });
  }

  async function move(order: LabOrder, to: string) {
    if (!picked) return;
    setBusy(order.id);
    const r = await api(`/manage/branches/${picked.id}/lab/orders/${order.id}`, 'PATCH', {
      status: to,
      ...(to === 'CANCELLED' ? { reason: 'اتلغى من لوحة الإدارة' } : {}),
    });
    setBusy('');
    if (!r.ok) {
      setMsg(r.status === 409 ? 'الطلب اتغير من مكان تاني. حدّث الصفحة وشوف آخر حالة.' : errOf(r.data as Json));
      await load();
      return;
    }
    setMsg(`الطلب ${order.reference} بقى «${labOrderStatusLabel(to)}».`);
    await load();
  }

  const inQueue = (queue: Queue) => (orders ?? []).filter((order) => order.status === queue);

  return (
    <>
      <h2>طوابير المعمل</h2>
      <p className="hint">
        الطوابير التلاتة زي ما المعمل شايفها بالظبط، وتقدر تحرّك طلب من طابور للتاني لما المعمل يتصل ومش لاقي الطلب. نفس قواعد شاشة المعمل:
        الطلب بيمشي لقدام بس، ومفيش رجوع لورا.
      </p>
      <BranchPicker
        label="المعمل"
        types={['LABORATORY']}
        value={picked?.id ?? ''}
        onPick={setPicked}
        hint="المعامل بس هي اللي ليها طوابير تحاليل."
      />

      {!picked ? (
        <div className="empty-state">
          <p>اختار معمل من القائمة فوق عشان تشوف طوابيره التلاتة.</p>
        </div>
      ) : orders === null ? (
        <p className="note" role="status">
          بيحمّل الطوابير…
        </p>
      ) : (
        <>
          <div className="lab-queue-counts" aria-label="عدد الطلبات في كل طابور">
            {LAB_QUEUES.map((queue) => (
              <span key={queue.key} className="member-tag" data-lab-count={queue.key}>
                {queue.label}: {counts[queue.key] ?? 0}
              </span>
            ))}
          </div>
          {LAB_QUEUES.map((queue) => {
            const rows = inQueue(queue.key);
            return (
              <section key={queue.key} data-lab-queue={queue.key} style={{ marginTop: 12 }}>
                <div className="admin-group-head">
                  <h3>
                    {queue.label} ({rows.length})
                  </h3>
                  <span className="note">{queue.hint}</span>
                </div>
                {rows.length === 0 ? (
                  <p className="note">مفيش طلبات في الطابور ده دلوقتي.</p>
                ) : (
                  <div className="results-list">
                    {rows.map((order) => (
                      <article className="card lab-order-card" key={order.id} data-lab-order={order.id}>
                        <div className="booking-head">
                          <strong>{order.patientName}</strong>
                          <span className="member-tag">{labOrderStatusLabel(order.status)}</span>
                          <span className="member-tag">{order.source === 'DESK' ? 'من المكتب' : 'من الموقع'}</span>
                        </div>
                        <div className="booking-lines">
                          <p className="note ltr-inline" dir="ltr">
                            {order.patientPhone} · {order.reference}
                          </p>
                          <p className="note">وصل: {arabicDateTime(order.createdAt)}</p>
                          <ul className="lab-order-tests">
                            {order.items.map((item) => (
                              <li key={item.id}>
                                {item.nameAr}
                                <span className="note">
                                  {' '}
                                  · {sampleLabel(item.sampleType)} · {turnaroundLabel(item.turnaroundHours)} ·{' '}
                                  {formatPrice(item.price, order.currency)}
                                </span>
                              </li>
                            ))}
                          </ul>
                          <p className="note">
                            {order.totalPrice === null
                              ? 'السعر عند المعمل (فيه تحليل من غير سعر مسجّل).'
                              : `الإجمالي: ${formatPrice(order.totalPrice, order.currency)}`}
                          </p>
                          {order.note && <p className="note">ملاحظة: {order.note}</p>}
                        </div>
                        <div className="inline-actions">
                          {MOVES.filter((to) => canMoveLabOrder(order.status, to)).map((to) => (
                            <button
                              key={to}
                              type="button"
                              className={to === 'CANCELLED' ? 'btn btn-ghost btn-sm btn-logout' : undefined}
                              disabled={busy === order.id}
                              onClick={() => ask(order, to)}
                            >
                              {LAB_MOVE_AR[to]}
                            </button>
                          ))}
                          {/* A status the rules know nothing about gets no button at all rather than a guess. */}
                          {MOVES.every((to) => !canMoveLabOrder(order.status, to)) && (
                            <span className="note">مفيش حركة متاحة للطلب ده.</span>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </>
      )}
      {dialog}
    </>
  );
}
