'use client';

import { useCallback, useState } from 'react';
import { useCancelledRead } from '../_lib/use-cancelled-read';
import PhotoUploader from './PhotoUploader';
import { UndoToast, useDeferredDelete } from './UndoToast';
import type { UploadedPhoto } from './PhotoUploader';
import { parseCoords } from './ClinicProfilePanel';
import { clinicPath } from '../_lib/safe-links';
import { formatPrice, offerValidity } from '../_lib/facility';
import { LAB_SAMPLE_AR, LAB_SAMPLE_KEYS, sampleLabel, turnaroundLabel } from '@motobas/contracts';
import DatePicker from './DatePicker';

type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: unknown }>;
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
  /** «نوع العينة» and «مدة النتيجة»: a laboratory's two extra facts about a test. Empty on anything that is not a test. */
  sampleType: string | null;
  turnaroundHours: number | null;
};
type Offer = { id: string; titleAr: string; details: string | null; startsOn: string | null; endsOn: string | null; isVisible: boolean };
/** What Google reads on the page, field by field, and whether the facility has filled it in. */
type SeoField = { key: string; label: string; hint: string; done: boolean };
type Seo = {
  fields: SeoField[];
  done: number;
  total: number;
  ready: boolean;
  values: { about: string; address: string; phone: string; latitude: number | null; longitude: number | null };
};
type Page = { items: Item[]; offers: Offer[]; photos: UploadedPhoto[]; seo?: Seo };

const emptyItem = { nameAr: '', categoryAr: '', price: '', description: '', sampleType: '', turnaroundHours: '' };
const emptyOffer = { titleAr: '', details: '', startsOn: '', endsOn: '' };

/**
 * A facility's public page content, edited in one place: the photos, the catalogue of products, departments or
 * extra items, the offers, and the fields Google needs to show the place in search. The facility's own account
 * and the admin panel both use this, so the two never drift apart and the admin can fix anything left wrong.
 */
export default function FacilityPagePanel({
  call,
  branchId,
  organizationId,
  admin,
  title,
  lab = false,
}: {
  call: Call;
  branchId: string;
  organizationId?: string;
  admin?: boolean;
  title?: string;
  /**
   * «المعمل»: the same catalogue, with the two facts a test needs and a product does not. One panel rather than a
   * second one, because the lab's tests are the place's catalogue and two screens editing one table is how the two
   * disagree about a price.
   */
  lab?: boolean;
}) {
  const paths = admin ? `/branches/${branchId}` : `/organizations/${organizationId}/branches/${branchId}`;
  const [page, setPage] = useState<Page | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(emptyItem);
  const [offerForm, setOfferForm] = useState(emptyOffer);
  const [edit, setEdit] = useState<{
    id: string;
    nameAr: string;
    categoryAr: string;
    price: string;
    description: string;
    sampleType: string;
    turnaroundHours: string;
  } | null>(null);
  const [seoForm, setSeoForm] = useState({ about: '', address: '', phone: '', mapLink: '' });

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const r = await call(`${paths}/page`, 'GET', undefined, signal);
      if (signal?.aborted) return;
      if (r.ok) {
        const data = r.data as Page;
        setPage(data);
        if (data.seo) {
          setSeoForm({
            about: data.seo.values.about,
            address: data.seo.values.address,
            phone: data.seo.values.phone,
            mapLink:
              data.seo.values.latitude !== null && data.seo.values.longitude !== null
                ? `${data.seo.values.latitude}, ${data.seo.values.longitude}`
                : '',
          });
        }
      } else setMsg('مقدرناش نحمّل بيانات صفحة المكان.');
    },
    [call, paths],
  );
  useCancelledRead(load);

  async function addItem() {
    setMsg('');
    if (form.nameAr.trim().length < 2) {
      setMsg(lab ? 'اكتب اسم التحليل.' : 'اكتب اسم المنتج أو الخدمة.');
      return;
    }
    const price = form.price.trim() === '' ? null : Number(form.price);
    if (price !== null && (!Number.isFinite(price) || price < 0)) {
      setMsg('السعر غير صحيح.');
      return;
    }
    setBusy(true);
    const r = await call(`${paths}/items`, 'POST', {
      nameAr: form.nameAr.trim(),
      ...(form.categoryAr.trim() ? { categoryAr: form.categoryAr.trim() } : {}),
      ...(form.description.trim() ? { description: form.description.trim() } : {}),
      ...(price === null ? {} : { price }),
      ...(lab && form.sampleType ? { sampleType: form.sampleType } : {}),
      ...(lab && form.turnaroundHours.trim() !== '' ? { turnaroundHours: Number(form.turnaroundHours) } : {}),
    });
    setBusy(false);
    if (r.ok) {
      setForm(emptyItem);
      setMsg('اتضاف. ظاهر على صفحة المكان دلوقتي.');
      await load();
    } else setMsg('مقدرناش نضيف. راجع البيانات وجرّب تاني.');
  }

  async function patchItem(item: Item, changes: Record<string, unknown>, done = 'اتحفظ.') {
    setBusy(true);
    const r = await call(`${paths}/items/${item.id}`, 'PATCH', changes);
    setBusy(false);
    setMsg(r.ok ? done : 'مقدرناش نحفظ.');
    if (r.ok) {
      setEdit(null);
      await load();
    }
  }

  // Removing an item or an offer from the page is reversible (it can be added again), so both ask with a toast
  // instead of a browser dialog: the row stays, marked as waiting, and the request goes when the toast closes.
  const { pending, ask, undo } = useDeferredDelete<{ kind: 'item' | 'offer'; id: string }>({
    onRun: async ({ kind, id }) => {
      setBusy(true);
      const r = await call(`${paths}/${kind === 'item' ? 'items' : 'offers'}/${id}`, 'DELETE');
      setBusy(false);
      if (r.ok) {
        setMsg(kind === 'item' ? 'اتحذف.' : 'اتحذف العرض.');
        await load();
      }
      return r.ok;
    },
    onError: (message) => setMsg(message),
  });

  async function addOffer() {
    setMsg('');
    if (offerForm.titleAr.trim().length < 2) {
      setMsg('اكتب عنوان العرض.');
      return;
    }
    setBusy(true);
    const r = await call(`${paths}/offers`, 'POST', {
      titleAr: offerForm.titleAr.trim(),
      ...(offerForm.details.trim() ? { details: offerForm.details.trim() } : {}),
      ...(offerForm.startsOn ? { startsOn: offerForm.startsOn } : {}),
      ...(offerForm.endsOn ? { endsOn: offerForm.endsOn } : {}),
    });
    setBusy(false);
    if (r.ok) {
      setOfferForm(emptyOffer);
      setMsg('اتضاف العرض. هيظهر على صفحة المكان طول ما هو ساري.');
      await load();
    } else setMsg('مقدرناش نضيف العرض.');
  }

  async function toggleOffer(offer: Offer) {
    setBusy(true);
    const r = await call(`${paths}/offers/${offer.id}`, 'PATCH', { isVisible: !offer.isVisible });
    setBusy(false);
    setMsg(r.ok ? 'اتحفظ.' : 'مقدرناش نحفظ.');
    if (r.ok) await load();
  }

  /**
   * The fields Google reads, saved from this screen: the intro, the address, the phone and the point on the
   * map. A facility saves them on its own page profile; the admin saves them on the branch itself.
   */
  async function saveSeo() {
    setMsg('');
    const about = seoForm.about.trim();
    const address = seoForm.address.trim();
    const phone = seoForm.phone.trim();
    if (address.length < 2) {
      setMsg('اكتب عنوان المكان. العنوان هو أهم حاجة جوجل بيستخدمها.');
      return;
    }
    if (phone !== '' && !/^[0-9+ ]{6,20}$/.test(phone)) {
      setMsg('التليفون لازم يكون أرقام بس، من 6 لـ20 رقم.');
      return;
    }
    let coords: { latitude: number; longitude: number } | null = null;
    if (seoForm.mapLink.trim() !== '') {
      const found = parseCoords(seoForm.mapLink);
      if (!found) {
        setMsg('مش قادرين نقرأ الموقع من اللينك. افتح المكان على جوجل مابس وانسخ اللينك، أو اكتب الإحداثيات زي 31.5204, 30.9500.');
        return;
      }
      coords = { latitude: Number(found.lat.toFixed(6)), longitude: Number(found.lng.toFixed(6)) };
    }
    setBusy(true);
    let ok = false;
    if (admin && organizationId) {
      const org = await call(`/organizations/${organizationId}`, 'PATCH', { description: about === '' ? null : about });
      const branch = await call(`/organizations/${organizationId}/branches/${branchId}`, 'PATCH', {
        addressLine: address,
        phone: phone === '' ? null : phone,
        ...(coords ?? {}),
      });
      ok = org.ok && branch.ok;
    } else {
      const r = await call(`${paths}/profile`, 'PATCH', {
        organizationDescription: about === '' ? null : about,
        addressLine: address,
        phone: phone === '' ? null : phone,
        ...(coords ?? {}),
      });
      ok = r.ok;
    }
    setBusy(false);
    setMsg(ok ? 'اتحفظ. البيانات دي هي اللي جوجل بيقراها على صفحة المكان.' : 'مقدرناش نحفظ. راجع البيانات وجرّب تاني.');
    if (ok) await load();
  }

  if (!page)
    return (
      <div className="manage-message">
        <p>{msg || 'جاري تحميل صفحة المكان...'}</p>
      </div>
    );

  const hidden = page.items.filter((i) => !i.isVisible).length;
  const seo = page.seo;

  return (
    <div className="manage-message">
      <h2>{title ?? 'صفحة المكان'}</h2>
      <p className="hint">
        كل اللي هنا بيظهر للمرضى على صفحة المكان: الصور، المنتجات أو الأقسام بأسعارها وتوفرها، والعروض. أي حاجة تخفيها مش هتظهر، وترجعها وقت
        ما تحب.
      </p>
      <p className="hint">
        الصفحة اللي المرضى بيشوفوها:{' '}
        <a href={clinicPath(branchId)} target="_blank" rel="noopener noreferrer">
          افتح صفحة المكان
        </a>
      </p>

      {seo && (
        <section aria-label="ظهورك على جوجل">
          <h3>
            ظهورك على جوجل ({seo.done} من {seo.total})
          </h3>
          <p className="hint">
            جوجل بيقرا الحقول دي من صفحة المكان ويكتبها في نتيجة البحث. اللي ناقص بيخلي الصفحة تظهر ناقصة، أو ما تظهرش خالص لو العنوان
            والتليفون مش موجودين.
          </p>
          <ul className="seo-checklist">
            {seo.fields.map((f) => (
              <li key={f.key}>
                <span className={`facility-badge${f.done ? ' ok' : ' off'}`}>{f.done ? 'مكتمل' : 'ناقص'}</span>
                <strong>{f.label}</strong>
                <span className="hint">{f.hint}</span>
              </li>
            ))}
          </ul>
          <div className="facility-add">
            <label style={{ flex: '1 1 100%' }}>
              تعريف بالمكان
              <textarea
                aria-label="تعريف بالمكان"
                rows={3}
                maxLength={1200}
                value={seoForm.about}
                onChange={(e) => setSeoForm({ ...seoForm, about: e.target.value })}
                placeholder="مثلا: عيادة أطفال وحديثي ولادة، فريق من 3 أطباء، ومعمل تحاليل داخل العيادة."
                style={{ width: '100%', font: 'inherit' }}
              />
            </label>
            <label>
              العنوان
              <input
                aria-label="عنوان المكان"
                value={seoForm.address}
                maxLength={300}
                onChange={(e) => setSeoForm({ ...seoForm, address: e.target.value })}
                placeholder="مثلا: شارع الجمهورية، أمام مسجد النور"
              />
            </label>
            <label>
              التليفون
              <input
                aria-label="تليفون المكان"
                value={seoForm.phone}
                inputMode="tel"
                dir="ltr"
                onChange={(e) => setSeoForm({ ...seoForm, phone: e.target.value })}
                placeholder="01000000000"
              />
            </label>
            <label style={{ flex: '1 1 100%' }}>
              الموقع على الخريطة
              <input
                aria-label="لينك الموقع على الخريطة"
                value={seoForm.mapLink}
                onChange={(e) => setSeoForm({ ...seoForm, mapLink: e.target.value })}
                placeholder="الصق لينك جوجل ماب للمكان أو اكتب الإحداثيات: 31.5204, 30.9500"
                style={{ width: '100%', direction: 'ltr', textAlign: 'left' }}
              />
            </label>
            <button type="button" disabled={busy} onClick={() => void saveSeo()}>
              حفظ بيانات جوجل
            </button>
          </div>
          {/* Two screens, two different things, and the checklist reads the one this panel does not write. The hours a
          patient reads on the page are the weekly hours typed in «بيانات العيادة»; «مواعيد العمل» publishes the
          bookable slots of each service. Naming the wrong screen sent owners round a loop that never completed. */}
          <p className="hint">
            المواعيد اللي المرضى بيشوفوها على صفحة المكان بتتسجل من شاشة «بيانات العيادة». شاشة «مواعيد العمل» بتعمل مواعيد الكشف اللي
            المرضى بيحجزوا فيها. والخدمات والأسعار من تحت في نفس الصفحة أو من «الخدمات والأسعار».
          </p>
          {seo.ready && <p className="hint">كل حاجة جوجل محتاجها موجودة على الصفحة دلوقتي.</p>}
        </section>
      )}

      <h3>الصور</h3>
      <PhotoUploader
        call={call}
        base={`${paths}/photos`}
        photos={page.photos}
        onChanged={(photos) => setPage((cur) => (cur ? { ...cur, photos } : cur))}
      />

      <h3>
        {lab ? 'التحاليل والأسعار' : 'المنتجات والأقسام'} ({page.items.length})
      </h3>
      <p className="hint">
        {lab
          ? 'كل تحليل هنا بيظهر على صفحة المعمل باسمه وسعره ونوع العينة ومدة النتيجة، والمرضى بيطلبوها من نفس الصفحة. رتّبهم بالترتيب اللي تحب المرضى يشوفوهم بيه، وعلّم أي تحليل «متاح» أو «مش متاح».'
          : 'صيدلية تكتب منتجاتها وأسعارها، مجمع طبي يكتب أقسامه، عيادة تكتب خدمات إضافية. علّم كل حاجة «متوفر» أو «غير متوفر» — المرضى بيشوفوا الحالة على طول.'}
      </p>
      {page.items.length ? (
        <div className="facility-admin-list">
          {page.items.map((item) => (
            <div
              key={item.id}
              className={`facility-admin-row${pending?.item.kind === 'item' && pending.item.id === item.id ? ' is-pending' : ''}`}
            >
              {edit?.id === item.id ? (
                <div className="facility-edit">
                  <label>
                    الاسم{' '}
                    <input
                      aria-label={`اسم ${item.nameAr}`}
                      value={edit.nameAr}
                      onChange={(e) => setEdit({ ...edit, nameAr: e.target.value })}
                    />
                  </label>
                  <label>
                    التصنيف{' '}
                    <input
                      aria-label={`تصنيف ${item.nameAr}`}
                      value={edit.categoryAr}
                      onChange={(e) => setEdit({ ...edit, categoryAr: e.target.value })}
                      placeholder="مثلا: مستلزمات"
                    />
                  </label>
                  <label>
                    السعر{' '}
                    <input
                      aria-label={`سعر ${item.nameAr}`}
                      inputMode="decimal"
                      value={edit.price}
                      onChange={(e) => setEdit({ ...edit, price: e.target.value })}
                    />
                  </label>
                  <label>
                    وصف{' '}
                    <input
                      aria-label={`وصف ${item.nameAr}`}
                      value={edit.description}
                      onChange={(e) => setEdit({ ...edit, description: e.target.value })}
                    />
                  </label>
                  {lab && (
                    <>
                      <label>
                        العينة{' '}
                        <select
                          aria-label={`نوع عينة ${item.nameAr}`}
                          value={edit.sampleType}
                          onChange={(e) => setEdit({ ...edit, sampleType: e.target.value })}
                        >
                          <option value="">مش محدد</option>
                          {LAB_SAMPLE_KEYS.map((key) => (
                            <option key={key} value={key}>
                              {LAB_SAMPLE_AR[key]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        مدة النتيجة بالساعات{' '}
                        <input
                          aria-label={`مدة نتيجة ${item.nameAr}`}
                          inputMode="numeric"
                          dir="ltr"
                          value={edit.turnaroundHours}
                          onChange={(e) => setEdit({ ...edit, turnaroundHours: e.target.value.replace(/[^0-9]/g, '') })}
                          placeholder="24"
                        />
                      </label>
                    </>
                  )}
                  <div className="facility-row-actions">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        const price = edit.price.trim() === '' ? null : Number(edit.price);
                        if (price !== null && (!Number.isFinite(price) || price < 0)) {
                          setMsg('السعر غير صحيح.');
                          return;
                        }
                        void patchItem(item, {
                          nameAr: edit.nameAr.trim(),
                          categoryAr: edit.categoryAr.trim() || null,
                          description: edit.description.trim() || null,
                          price,
                          ...(lab
                            ? {
                                sampleType: edit.sampleType || null,
                                turnaroundHours: edit.turnaroundHours.trim() === '' ? null : Number(edit.turnaroundHours),
                              }
                            : {}),
                        });
                      }}
                    >
                      حفظ
                    </button>
                    <button type="button" onClick={() => setEdit(null)}>
                      إلغاء
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="facility-row-main">
                    <strong>{item.nameAr}</strong>
                    {item.categoryAr && <span className="result-type">{item.categoryAr}</span>}
                    <span className="facility-price">{formatPrice(item.price, item.currency)}</span>
                  </div>
                  {lab && (
                    <p className="hint" data-lab-test-facts>
                      العينة: {sampleLabel(item.sampleType)} · النتيجة: {turnaroundLabel(item.turnaroundHours)}
                    </p>
                  )}
                  {item.description && <p className="hint">{item.description}</p>}
                  <div className="facility-row-actions">
                    <span className={`facility-badge${item.isVisible ? '' : ' off'}`}>{item.isVisible ? 'ظاهر' : 'مخفي'}</span>
                    <span className={`facility-badge${item.isAvailable ? ' ok' : ' off'}`}>{item.isAvailable ? 'متوفر' : 'غير متوفر'}</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        setEdit({
                          id: item.id,
                          nameAr: item.nameAr,
                          categoryAr: item.categoryAr ?? '',
                          price: item.price === null ? '' : String(item.price),
                          description: item.description ?? '',
                          sampleType: item.sampleType ?? '',
                          turnaroundHours: item.turnaroundHours === null ? '' : String(item.turnaroundHours),
                        })
                      }
                    >
                      تعديل
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void patchItem(
                          item,
                          { isAvailable: !item.isAvailable },
                          item.isAvailable ? 'اتعلّم إنه غير متوفر.' : 'اتعلّم إنه متوفر.',
                        )
                      }
                    >
                      {item.isAvailable ? 'غير متوفر' : 'متوفر'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void patchItem(item, { isVisible: !item.isVisible }, item.isVisible ? 'اتخفي من الصفحة.' : 'ظهر على الصفحة.')
                      }
                    >
                      {item.isVisible ? 'إخفاء' : 'إظهار'}
                    </button>
                    <button
                      type="button"
                      className="danger-button"
                      disabled={busy}
                      onClick={() => ask({ kind: 'item', id: item.id }, `«${item.nameAr}»`)}
                    >
                      حذف
                    </button>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="hint">{lab ? 'لسه مفيش تحاليل. ضيف أول تحليل تحت — من غيره المرضى مش هيقدروا يطلبوا حاجة.' : 'لسه مفيش منتجات أو أقسام. ضيف أول واحدة تحت.'}</p>
      )}
      {hidden > 0 && <p className="hint">فيه {hidden} عنصر مخفي مش ظاهر للمرضى.</p>}

      <h3>{lab ? 'إضافة تحليل' : 'إضافة منتج أو قسم'}</h3>
      <div className="facility-add">
        <input
          aria-label={lab ? 'اسم التحليل' : 'اسم المنتج أو الخدمة'}
          placeholder={lab ? 'مثلا: صورة دم كاملة' : 'مثلا: جهاز قياس ضغط'}
          value={form.nameAr}
          onChange={(e) => setForm({ ...form, nameAr: e.target.value })}
        />
        <input
          aria-label="التصنيف"
          placeholder="التصنيف (اختياري) مثلا: أجهزة"
          value={form.categoryAr}
          onChange={(e) => setForm({ ...form, categoryAr: e.target.value })}
        />
        <input
          aria-label="السعر"
          placeholder="السعر بالجنيه (اختياري)"
          inputMode="decimal"
          value={form.price}
          onChange={(e) => setForm({ ...form, price: e.target.value })}
        />
        <input
          aria-label="وصف مختصر"
          placeholder="وصف مختصر (اختياري)"
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
        />
        {lab && (
          <>
            <select
              aria-label="نوع العينة"
              value={form.sampleType}
              onChange={(e) => setForm({ ...form, sampleType: e.target.value })}
            >
              <option value="">نوع العينة (اختياري)</option>
              {LAB_SAMPLE_KEYS.map((key) => (
                <option key={key} value={key}>
                  {LAB_SAMPLE_AR[key]}
                </option>
              ))}
            </select>
            <input
              aria-label="مدة النتيجة بالساعات"
              placeholder="مدة النتيجة بالساعات (اختياري) مثلا 24"
              inputMode="numeric"
              dir="ltr"
              value={form.turnaroundHours}
              onChange={(e) => setForm({ ...form, turnaroundHours: e.target.value.replace(/[^0-9]/g, '') })}
            />
          </>
        )}
        <button type="button" disabled={busy} onClick={() => void addItem()}>
          إضافة
        </button>
      </div>

      <h3>العروض ({page.offers.length})</h3>
      <p className="hint">عرض بيظهر في أعلى صفحة المكان. لو حطيت تاريخ بداية ونهاية، العرض بيتشال لوحده بعد النهاية.</p>
      {page.offers.length ? (
        <div className="facility-admin-list">
          {page.offers.map((offer) => (
            <div
              key={offer.id}
              className={`facility-admin-row${pending?.item.kind === 'offer' && pending.item.id === offer.id ? ' is-pending' : ''}`}
            >
              <div className="facility-row-main">
                <strong>{offer.titleAr}</strong>
                <span className={`facility-badge${offer.isVisible ? '' : ' off'}`}>{offer.isVisible ? 'ظاهر' : 'مخفي'}</span>
              </div>
              {offer.details && <p className="hint">{offer.details}</p>}
              <p className="hint">{offerValidity(offer) || 'من غير تاريخ نهاية'}</p>
              <div className="facility-row-actions">
                <button type="button" disabled={busy} onClick={() => void toggleOffer(offer)}>
                  {offer.isVisible ? 'إخفاء' : 'إظهار'}
                </button>
                <button
                  type="button"
                  className="danger-button"
                  disabled={busy}
                  onClick={() => ask({ kind: 'offer', id: offer.id }, `عرض «${offer.titleAr}»`)}
                >
                  حذف
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="hint">مفيش عروض دلوقتي.</p>
      )}

      <h3>إضافة عرض</h3>
      <div className="facility-add">
        <input
          aria-label="عنوان العرض"
          placeholder="مثلا: خصم 10% على التحاليل"
          value={offerForm.titleAr}
          onChange={(e) => setOfferForm({ ...offerForm, titleAr: e.target.value })}
        />
        <input
          aria-label="تفاصيل العرض"
          placeholder="تفاصيل (اختياري)"
          value={offerForm.details}
          onChange={(e) => setOfferForm({ ...offerForm, details: e.target.value })}
        />
        <label>
          من <DatePicker ariaLabel="بداية العرض" value={offerForm.startsOn} onChange={(v) => setOfferForm({ ...offerForm, startsOn: v })} />
        </label>
        <label>
          لحد <DatePicker ariaLabel="نهاية العرض" value={offerForm.endsOn} onChange={(v) => setOfferForm({ ...offerForm, endsOn: v })} />
        </label>
        <button type="button" disabled={busy} onClick={() => void addOffer()}>
          إضافة العرض
        </button>
      </div>

      {msg && <p role="status">{msg}</p>}
      <UndoToast pending={pending} onUndo={undo} />
    </div>
  );
}
