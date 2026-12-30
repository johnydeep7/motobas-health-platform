'use client';

import { useCallback, useEffect, useState } from 'react';
import { DeleteBtn, EditBtn, errOf } from '../shared';
import { api } from '../shared';
import { ORG_TYPES } from '../labels';
import { formatPrice } from '../../../_lib/facility';
import { BOOKING_MODE_AR } from '../../../_lib/labels';
import { LAB_SAMPLE_AR, LAB_SAMPLE_KEYS, sampleLabel, turnaroundLabel } from '@motobas/contracts';
import BranchPicker from './BranchPicker';
import type { PickedBranch } from './BranchPicker';
import type { Json } from '../types';

/** One line of a branch's catalogue: a lab's test, a clinic's service, a pharmacy's product. */
type Item = {
  id: string;
  nameAr: string;
  description: string | null;
  categoryAr: string | null;
  price: number | null;
  currency: string;
  isAvailable: boolean;
  isVisible: boolean;
  position: number;
  sampleType: string | null;
  turnaroundHours: number | null;
};

const emptyForm = { nameAr: '', categoryAr: '', price: '', description: '', sampleType: '', turnaroundHours: '' };

/**
 * One bookable service of the branch: the rows a patient sees under «الخدمات والحجز» and books from.
 *
 * It lives in another table than the catalogue (`BranchService`, not `FacilityItem`), which is why the section lists it
 * with its own badge: a clinic's real services are these, and a tab that showed only the catalogue said «٠ بند» for a
 * clinic whose page carries three services.
 */
type Service = {
  id: string;
  nameAr: string;
  category: string;
  description: string | null;
  isActive: boolean;
  bookingMode: string;
  durationMinutes: number | null;
  price: number | null;
  currency: string;
  priceVerified: boolean;
  doctorName: string | null;
  /** How many branches offer the same service: the name is one catalogue row, so a rename reaches all of them. */
  sharedBranches: number;
};

/**
 * «بنود الفروع والأسعار»: every branch's catalogue, from the panel.
 *
 * The catalogue is what a patient reads before he picks a place: the tests a laboratory offers and what they cost, the
 * services a clinic added, the products a pharmacy sells. The facility can edit it from its own account, and until now
 * the panel could only reach it from inside «صفحات المنشآت», one place at a time and without a way to order it.
 *
 * So this section is the catalogue itself, for any branch: add, edit, hide, show, delete, and put the rows in the order
 * the page should read them. The order is dragged, and the arrows beside the handle do the same thing from the keyboard:
 * a row he can only move with a mouse is a row he cannot move from a phone.
 *
 * A laboratory's rows carry «نوع العينة» and «مدة النتيجة» because a test needs them; every other place leaves them
 * empty and never sees them.
 */
export function ItemsTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [picked, setPicked] = useState<PickedBranch | null>(null);
  const [items, setItems] = useState<Item[] | null>(null);
  const [services, setServices] = useState<Service[] | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [dragId, setDragId] = useState('');
  const lab = picked?.type === 'LABORATORY';

  const load = useCallback(async () => {
    if (!picked) return;
    const r = await api(`/manage/branches/${picked.id}/page`);
    if (!r.ok) {
      setItems([]);
      setServices([]);
      setMsg('مقدرناش نحمّل بنود الفرع. جرّب تحديث الصفحة.');
      return;
    }
    const body = r.data as { items?: Item[]; services?: Service[] };
    setItems(body.items ?? []);
    setServices(body.services ?? []);
  }, [picked, setMsg]);

  useEffect(() => {
    setItems(null);
    setServices(null);
    void load();
  }, [load]);

  const rows = items ?? [];
  const bookable = services ?? [];

  /** The whole list, in its new order: what the API checks against the branch before it writes anything. */
  async function saveOrder(ids: string[]) {
    if (!picked) return;
    setBusy(true);
    const r = await api(`/manage/branches/${picked.id}/items/reorder`, 'POST', { ids });
    setBusy(false);
    if (!r.ok) {
      setMsg(errOf(r.data as Json));
      await load();
      return;
    }
    setMsg('اتحفظ الترتيب.');
    await load();
  }

  /** One step up or down, which is the same move the drag makes, done from the keyboard. */
  async function step(id: string, direction: -1 | 1) {
    const ids = rows.map((row) => row.id);
    const from = ids.indexOf(id);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= ids.length) return;
    ids.splice(to, 0, ...ids.splice(from, 1));
    await saveOrder(ids);
  }

  /** A row dropped on another row takes its place, and everything between them shifts. */
  async function dropOn(targetId: string) {
    if (!dragId || dragId === targetId) return;
    const ids = rows.map((row) => row.id);
    const from = ids.indexOf(dragId);
    const to = ids.indexOf(targetId);
    setDragId('');
    if (from < 0 || to < 0) return;
    ids.splice(to, 0, ...ids.splice(from, 1));
    await saveOrder(ids);
  }

  async function patch(item: Item, changes: Record<string, unknown>, done: string) {
    setBusy(true);
    const r = await api(`/manage/branches/${picked?.id}/items/${item.id}`, 'PATCH', changes);
    setBusy(false);
    setMsg(r.ok ? done : errOf(r.data as Json));
    if (r.ok) await load();
  }

  async function addItem() {
    if (!picked) return;
    if (form.nameAr.trim().length < 2) {
      setMsg(lab ? 'اكتب اسم التحليل.' : 'اكتب اسم البند.');
      return;
    }
    const price = form.price.trim() === '' ? null : Number(form.price);
    if (price !== null && (!Number.isFinite(price) || price < 0)) {
      setMsg('السعر غير صحيح.');
      return;
    }
    setBusy(true);
    const r = await api(`/manage/branches/${picked.id}/items`, 'POST', {
      nameAr: form.nameAr.trim(),
      ...(form.categoryAr.trim() ? { categoryAr: form.categoryAr.trim() } : {}),
      ...(form.description.trim() ? { description: form.description.trim() } : {}),
      ...(price === null ? {} : { price }),
      ...(lab && form.sampleType ? { sampleType: form.sampleType } : {}),
      ...(lab && form.turnaroundHours.trim() !== '' ? { turnaroundHours: Number(form.turnaroundHours) } : {}),
    });
    setBusy(false);
    if (!r.ok) {
      setMsg(errOf(r.data as Json));
      return;
    }
    setForm(emptyForm);
    setMsg('اتضاف البند. ظاهر على صفحة المكان دلوقتي.');
    await load();
  }

  const itemFields = (item: Item) => [
    { key: 'nameAr', label: 'الاسم', value: item.nameAr },
    { key: 'categoryAr', label: 'القسم', value: item.categoryAr },
    { key: 'price', label: 'السعر', value: item.price, type: 'number' as const },
    { key: 'description', label: 'الوصف', value: item.description },
    ...(lab
      ? [
          {
            key: 'sampleType',
            label: 'نوع العينة',
            value: item.sampleType,
            type: 'select' as const,
            options: Object.entries(LAB_SAMPLE_AR),
          },
          { key: 'turnaroundHours', label: 'مدة النتيجة بالساعات', value: item.turnaroundHours, type: 'number' as const },
        ]
      : []),
  ];

  return (
    <>
      <h2>بنود الفروع والأسعار</h2>
      <p className="hint">
        كل بند على صفحة أي فرع: التحاليل وأسعارها في المعمل، الخدمات في العيادة، المنتجات في الصيدلية. تضيف، تعدّل، تخفي، تحذف، وترتّب الصفوف
        زي ما تحب تظهر للمرضى.
      </p>
      <BranchPicker
        label="الفرع"
        value={picked?.id ?? ''}
        onPick={(branch) => {
          setPicked(branch);
          setForm(emptyForm);
        }}
        hint="دوّر باسم المنشأة أو الفرع، وبعدها اختار الفرع عشان تشوف بنوده."
      />

      {!picked ? (
        <div className="empty-state">
          <p>اختار فرع من القائمة فوق، وهتلاقي بنوده كلها هنا.</p>
        </div>
      ) : (
        <>
          <h2>
            {picked.organizationName} · {picked.name}{' '}
            <span className="result-type">
              {ORG_TYPES[picked.type] ?? picked.type} · {bookable.length} خدمة قابلة للحجز · {rows.length} بند
            </span>
          </h2>

          {/*
            The bookable services first: they are what a patient books from, and they are the reason a clinic's catalogue
            looked empty. A row carries its own badge because what he can do with it is different — it is edited here,
            but it is not dragged and not deleted from here, since its order and its bookings belong to the service.
          */}
          <h3 style={{ marginTop: 10 }}>الخدمات القابلة للحجز ({bookable.length})</h3>
          <p className="note">
            دي الخدمات اللي المرضى بيشوفوها في «الخدمات والحجز» ويحجزوا عليها. السعر ملك الفرع، فبيتعدل من هنا. الاسم صف واحد في كتالوج
            الخدمات بيستخدمه كل فرع بيقدم نفس الخدمة، فبيتعدل من تاب «الخدمات» مش من هنا. والترتيب والحذف برضه مش من هنا: الخدمة عليها
            مواعيد وحجوزات، فبتتدار من «المنشآت والفروع».
          </p>
          {services === null ? (
            <p className="note" role="status">
              بيحمّل الخدمات…
            </p>
          ) : bookable.length === 0 ? (
            <div className="empty-state">
              <p>الفرع ده مفيهوش خدمات قابلة للحجز، فالمريض مش هيشوف قسم «الخدمات والحجز».</p>
            </div>
          ) : (
            <div className="results-list">
              {bookable.map((service) => (
                <article className="result-card" key={service.id} data-service={service.id}>
                  <h2>
                    {service.nameAr} <span className="result-type">خدمة قابلة للحجز</span>{' '}
                    <span className="result-type">
                      {formatPrice(service.price, service.currency)}
                      {` · ${BOOKING_MODE_AR[service.bookingMode] ?? service.bookingMode}`}
                      {service.doctorName ? ` · د. ${service.doctorName}` : ''}
                      {service.isActive ? '' : ' · مقفولة، مش ظاهرة للمرضى'}
                    </span>
                  </h2>
                  {service.description && <p className="note">{service.description}</p>}
                  <div className="result-meta">
                    <EditBtn
                      small
                      clearable={['price']}
                      fields={[{ key: 'price', label: 'السعر', value: service.price, type: 'number' }]}
                      onSave={async (changes) => {
                        const price = String(changes.price ?? '').trim();
                        // An emptied box is a decision, not a missing value: the price goes back to «مش مسجّل»
                        // instead of the row keeping a number nobody can remove.
                        if (!price) {
                          const cleared = await api(`/manage/branches/${picked.id}/services/${service.id}`, 'PATCH', {
                            price: null,
                          });
                          if (!cleared.ok) return errOf(cleared.data as Json);
                          setMsg('اتشال السعر. الصفحة بقت بتقول «السعر لسه مش مؤكد».');
                          await load();
                          return '';
                        }
                        const value = Number(price);
                        if (!Number.isFinite(value) || value < 0) return 'السعر غير صحيح.';
                        const r = await api(`/manage/branches/${picked.id}/services/${service.id}`, 'PATCH', { price: value });
                        if (!r.ok) return errOf(r.data as Json);
                        setMsg('اتحفظ سعر الخدمة، والسعر بقى مؤكدًا للمرضى.');
                        await load();
                        return '';
                      }}
                    />{' '}
                    {service.sharedBranches > 1 && (
                      <span className="note">الاسم مستخدم في {service.sharedBranches} فرع، وبيتعدل من تاب «الخدمات»</span>
                    )}{' '}
                    <a href="#services">عدّل الاسم في «الخدمات»</a> <a href="#orgs">روح عدّلها في «المنشآت والفروع»</a>
                  </div>
                </article>
              ))}
            </div>
          )}

          <div className="manage-panel" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <input
              aria-label="اسم البند"
              placeholder={lab ? 'اسم التحليل' : 'اسم البند أو الخدمة'}
              value={form.nameAr}
              onChange={(e) => setForm({ ...form, nameAr: e.target.value })}
              style={{ padding: 8 }}
            />
            <input
              aria-label="القسم"
              placeholder="القسم (اختياري)"
              value={form.categoryAr}
              onChange={(e) => setForm({ ...form, categoryAr: e.target.value })}
              style={{ padding: 8 }}
            />
            <input
              aria-label="السعر"
              placeholder="السعر"
              inputMode="decimal"
              value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
              style={{ padding: 8, width: 100 }}
            />
            <input
              aria-label="الوصف"
              placeholder="الوصف (اختياري)"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              style={{ padding: 8 }}
            />
            {lab && (
              <>
                <select aria-label="نوع العينة" value={form.sampleType} onChange={(e) => setForm({ ...form, sampleType: e.target.value })}>
                  <option value="">نوع العينة (اختياري)</option>
                  {LAB_SAMPLE_KEYS.map((key) => (
                    <option key={key} value={key}>
                      {LAB_SAMPLE_AR[key]}
                    </option>
                  ))}
                </select>
                <input
                  aria-label="مدة النتيجة بالساعات"
                  placeholder="مدة النتيجة (ساعات)"
                  inputMode="numeric"
                  value={form.turnaroundHours}
                  onChange={(e) => setForm({ ...form, turnaroundHours: e.target.value })}
                  style={{ padding: 8, width: 130 }}
                />
              </>
            )}
            <button type="button" className="admin-submit" disabled={busy} onClick={() => void addItem()}>
              إضافة
            </button>
          </div>

          <h3 style={{ marginTop: 10 }}>بنود الكتالوج ({rows.length})</h3>
          <p className="note">
            البنود دي كتالوج المكان نفسه (منتجات الصيدلية، تحاليل المعمل، خدمات إضافية للعيادة). اسحب الصف من المقبض وحطه في مكانه، أو
            استخدم السهمين فوق وتحت. الترتيب بيتحفظ لوحده، وهو نفس الترتيب اللي المرضى هيشوفوه على صفحة المكان.
          </p>

          {items === null ? (
            <p className="note" role="status">
              بيحمّل البنود…
            </p>
          ) : rows.length === 0 ? (
            <div className="empty-state">
              <p>الفرع ده مفيهوش بنود لسه. ضيف أول بند من الفورم فوق.</p>
            </div>
          ) : (
            <div className="results-list">
              {rows.map((item, index) => (
                <article
                  className="result-card"
                  key={item.id}
                  data-item={item.id}
                  draggable
                  onDragStart={(e) => {
                    setDragId(item.id);
                    e.dataTransfer?.setData('text/plain', item.id);
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    void dropOn(item.id);
                  }}
                  style={dragId === item.id ? { opacity: 0.5 } : undefined}
                >
                  <h2>
                    <span aria-hidden="true" title="اسحب لتغيير الترتيب" style={{ cursor: 'grab', marginInlineEnd: 6 }}>
                      ⠿
                    </span>
                    {item.nameAr}{' '}
                    <span className="result-type">
                      {formatPrice(item.price, item.currency)}
                      {item.categoryAr ? ` · ${item.categoryAr}` : ''}
                      {lab ? ` · ${sampleLabel(item.sampleType)} · ${turnaroundLabel(item.turnaroundHours)}` : ''}
                      {` · ${item.isVisible ? 'ظاهر' : 'مخفي'} · ${item.isAvailable ? 'متوفر' : 'مش متوفر'}`}
                    </span>
                  </h2>
                  {item.description && <p className="note">{item.description}</p>}
                  <div className="result-meta">
                    <button
                      type="button"
                      aria-label={`طلّع ${item.nameAr} فوق`}
                      disabled={busy || index === 0}
                      onClick={() => void step(item.id, -1)}
                    >
                      ▲
                    </button>
                    <button
                      type="button"
                      aria-label={`نزّل ${item.nameAr} تحت`}
                      disabled={busy || index === rows.length - 1}
                      onClick={() => void step(item.id, 1)}
                    >
                      ▼
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void patch(
                          item,
                          { isVisible: !item.isVisible },
                          item.isVisible ? 'البند اتخبى من الصفحة.' : 'البند ظهر على الصفحة.',
                        )
                      }
                    >
                      {item.isVisible ? 'إخفاء' : 'إظهار'}
                    </button>
                    <button type="button" disabled={busy} onClick={() => void patch(item, { isAvailable: !item.isAvailable }, 'اتحفظ.')}>
                      {item.isAvailable ? 'علّمه مش متوفر' : 'علّمه متوفر'}
                    </button>
                    <EditBtn
                      fields={itemFields(item)}
                      onSave={async (changes) => {
                        const r = await api(`/manage/branches/${picked.id}/items/${item.id}`, 'PATCH', changes);
                        if (!r.ok) return errOf(r.data as Json);
                        setMsg('اتحفظ التعديل.');
                        await load();
                        return '';
                      }}
                    />{' '}
                    <DeleteBtn
                      name={item.nameAr}
                      onDelete={async (reason) => {
                        const r = await api(`/manage/branches/${picked.id}/items/${item.id}`, 'DELETE', { reason });
                        if (!r.ok) return errOf(r.data as Json);
                        setMsg('اتحذف البند.');
                        await load();
                        return '';
                      }}
                    />
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}
