'use client';

import { useCallback, useEffect, useState } from 'react';
import PhotoUploader from './PhotoUploader';
import type { UploadedPhoto } from './PhotoUploader';
import { formatPrice, offerValidity } from '../_lib/facility';

type Call = (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status: number; data: unknown }>;
type Item = {
  id: string; nameAr: string; description: string | null; categoryAr: string | null;
  price: number | null; currency: string; isAvailable: boolean; isVisible: boolean; position: number;
};
type Offer = { id: string; titleAr: string; details: string | null; startsOn: string | null; endsOn: string | null; isVisible: boolean };
type Page = { items: Item[]; offers: Offer[]; photos: UploadedPhoto[] };

const emptyItem = { nameAr: '', categoryAr: '', price: '', description: '' };
const emptyOffer = { titleAr: '', details: '', startsOn: '', endsOn: '' };

/**
 * A facility's public page content, edited in one place: the photos, the catalogue of products, departments or
 * extra items, and the offers. The facility's own account and the admin panel both use this, so the two never
 * drift apart and the admin can fix anything the facility left wrong.
 */
export default function FacilityPagePanel({ call, branchId, organizationId, admin, title }: {
  call: Call; branchId: string; organizationId?: string; admin?: boolean; title?: string;
}) {
  const paths = admin ? `/branches/${branchId}` : `/organizations/${organizationId}/branches/${branchId}`;
  const [page, setPage] = useState<Page | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(emptyItem);
  const [offerForm, setOfferForm] = useState(emptyOffer);
  const [edit, setEdit] = useState<{ id: string; nameAr: string; categoryAr: string; price: string; description: string } | null>(null);

  const load = useCallback(async () => {
    const r = await call(`${paths}/page`);
    if (r.ok) setPage(r.data as Page);
    else setMsg('تعذر تحميل بيانات صفحة المكان.');
  }, [call, paths]);
  useEffect(() => { void load(); }, [load]);


  async function addItem() {
    setMsg('');
    if (form.nameAr.trim().length < 2) { setMsg('اكتب اسم المنتج أو الخدمة.'); return; }
    const price = form.price.trim() === '' ? null : Number(form.price);
    if (price !== null && (!Number.isFinite(price) || price < 0)) { setMsg('السعر غير صحيح.'); return; }
    setBusy(true);
    const r = await call(`${paths}/items`, 'POST', {
      nameAr: form.nameAr.trim(),
      ...(form.categoryAr.trim() ? { categoryAr: form.categoryAr.trim() } : {}),
      ...(form.description.trim() ? { description: form.description.trim() } : {}),
      ...(price === null ? {} : { price }),
    });
    setBusy(false);
    if (r.ok) { setForm(emptyItem); setMsg('اتضاف. ظاهر على صفحة المكان دلوقتي.'); await load(); }
    else setMsg('تعذر الإضافة. راجع البيانات وجرب تاني.');
  }

  async function patchItem(item: Item, changes: Record<string, unknown>, done = 'اتحفظ.') {
    setMsg(''); setBusy(true);
    const r = await call(`${paths}/items/${item.id}`, 'PATCH', changes);
    setBusy(false);
    setMsg(r.ok ? done : 'تعذر الحفظ.');
    if (r.ok) { setEdit(null); await load(); }
  }

  async function removeItem(item: Item) {
    if (!window.confirm(`تحذف «${item.nameAr}» من صفحة المكان؟`)) return;
    setMsg(''); setBusy(true);
    const r = await call(`${paths}/items/${item.id}`, 'DELETE');
    setBusy(false);
    setMsg(r.ok ? 'اتحذف.' : 'تعذر الحذف.');
    if (r.ok) await load();
  }

  async function addOffer() {
    setMsg('');
    if (offerForm.titleAr.trim().length < 2) { setMsg('اكتب عنوان العرض.'); return; }
    if (offerForm.startsOn && offerForm.endsOn && offerForm.endsOn < offerForm.startsOn) { setMsg('العرض مينفعش يخلص قبل ما يبدأ.'); return; }
    setBusy(true);
    const r = await call(`${paths}/offers`, 'POST', {
      titleAr: offerForm.titleAr.trim(),
      ...(offerForm.details.trim() ? { details: offerForm.details.trim() } : {}),
      ...(offerForm.startsOn ? { startsOn: offerForm.startsOn } : {}),
      ...(offerForm.endsOn ? { endsOn: offerForm.endsOn } : {}),
    });
    setBusy(false);
    if (r.ok) { setOfferForm(emptyOffer); setMsg('اتضاف العرض. هيظهر على صفحة المكان طول ما هو ساري.'); await load(); }
    else setMsg('تعذر إضافة العرض.');
  }

  async function toggleOffer(offer: Offer) {
    setBusy(true);
    const r = await call(`${paths}/offers/${offer.id}`, 'PATCH', { isVisible: !offer.isVisible });
    setBusy(false);
    setMsg(r.ok ? (offer.isVisible ? 'العرض اتخفي.' : 'العرض ظهر تاني.') : 'تعذر التغيير.');
    if (r.ok) await load();
  }

  async function removeOffer(offer: Offer) {
    if (!window.confirm(`تحذف عرض «${offer.titleAr}»؟`)) return;
    setBusy(true);
    const r = await call(`${paths}/offers/${offer.id}`, 'DELETE');
    setBusy(false);
    setMsg(r.ok ? 'اتحذف العرض.' : 'تعذر الحذف.');
    if (r.ok) await load();
  }

  if (!page) return <div className="manage-message"><p>{msg || 'جاري تحميل صفحة المكان...'}</p></div>;

  const hidden = page.items.filter((i) => !i.isVisible).length;

  return <div className="manage-message">
    <h2>{title ?? 'صفحة المكان'}</h2>
    <p className="hint">كل اللي هنا بيظهر للمرضى على صفحة المكان: الصور، المنتجات أو الأقسام بأسعارها وتوفرها، والعروض. أي حاجة تخفيها مش هتظهر، وترجعها وقت ما تحب.</p>
    <p className="hint">الصفحة اللي المرضى بيشوفوها: <a href={`/clinic?id=${branchId}`} target="_blank" rel="noopener noreferrer">افتح صفحة المكان</a></p>

    <h3>الصور</h3>
    <PhotoUploader call={call} base={`${paths}/photos`} photos={page.photos} onChanged={(photos) => setPage((cur) => (cur ? { ...cur, photos } : cur))} />

    <h3>المنتجات والأقسام ({page.items.length})</h3>
    <p className="hint">صيدلية تكتب منتجاتها وأسعارها، مجمع طبي يكتب أقسامه، عيادة تكتب خدمات إضافية. علّم كل حاجة «متوفر» أو «غير متوفر» — المرضى بيشوفوا الحالة على طول.</p>
    {page.items.length ? <div className="facility-admin-list">{page.items.map((item) => <div key={item.id} className="facility-admin-row">
      {edit?.id === item.id
        ? <div className="facility-edit">
            <label>الاسم <input aria-label={`اسم ${item.nameAr}`} value={edit.nameAr} onChange={(e) => setEdit({ ...edit, nameAr: e.target.value })} /></label>
            <label>التصنيف <input aria-label={`تصنيف ${item.nameAr}`} value={edit.categoryAr} onChange={(e) => setEdit({ ...edit, categoryAr: e.target.value })} placeholder="مثلا: مستلزمات" /></label>
            <label>السعر <input aria-label={`سعر ${item.nameAr}`} inputMode="decimal" value={edit.price} onChange={(e) => setEdit({ ...edit, price: e.target.value })} /></label>
            <label>وصف <input aria-label={`وصف ${item.nameAr}`} value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></label>
            <div className="facility-row-actions">
              <button type="button" disabled={busy} onClick={() => {
                const price = edit.price.trim() === '' ? null : Number(edit.price);
                if (price !== null && (!Number.isFinite(price) || price < 0)) { setMsg('السعر غير صحيح.'); return; }
                void patchItem(item, {
                  nameAr: edit.nameAr.trim(), categoryAr: edit.categoryAr.trim() || null,
                  description: edit.description.trim() || null, price,
                });
              }}>حفظ</button>
              <button type="button" onClick={() => setEdit(null)}>إلغاء</button>
            </div>
          </div>
        : <>
            <div className="facility-row-main">
              <strong>{item.nameAr}</strong>
              {item.categoryAr && <span className="result-type">{item.categoryAr}</span>}
              <span className="facility-price">{formatPrice(item.price, item.currency)}</span>
            </div>
            {item.description && <p className="hint">{item.description}</p>}
            <div className="facility-row-actions">
              <span className={`facility-badge${item.isVisible ? '' : ' off'}`}>{item.isVisible ? 'ظاهر' : 'مخفي'}</span>
              <span className={`facility-badge${item.isAvailable ? ' ok' : ' off'}`}>{item.isAvailable ? 'متوفر' : 'غير متوفر'}</span>
              <button type="button" disabled={busy} onClick={() => setEdit({ id: item.id, nameAr: item.nameAr, categoryAr: item.categoryAr ?? '', price: item.price === null ? '' : String(item.price), description: item.description ?? '' })}>تعديل</button>
              <button type="button" disabled={busy} onClick={() => void patchItem(item, { isAvailable: !item.isAvailable }, item.isAvailable ? 'اتعلّم إنه غير متوفر.' : 'اتعلّم إنه متوفر.')}>{item.isAvailable ? 'غير متوفر' : 'متوفر'}</button>
              <button type="button" disabled={busy} onClick={() => void patchItem(item, { isVisible: !item.isVisible }, item.isVisible ? 'اتخفي من الصفحة.' : 'ظهر على الصفحة.')}>{item.isVisible ? 'إخفاء' : 'إظهار'}</button>
              <button type="button" className="danger-button" disabled={busy} onClick={() => void removeItem(item)}>حذف</button>
            </div>
          </>}
    </div>)}</div> : <p className="hint">لسه مفيش منتجات أو أقسام. ضيف أول واحدة تحت.</p>}
    {hidden > 0 && <p className="hint">فيه {hidden} عنصر مخفي مش ظاهر للمرضى.</p>}

    <h3>إضافة منتج أو قسم</h3>
    <div className="facility-add">
      <input aria-label="اسم المنتج أو الخدمة" placeholder="مثلا: جهاز قياس ضغط" value={form.nameAr} onChange={(e) => setForm({ ...form, nameAr: e.target.value })} />
      <input aria-label="التصنيف" placeholder="التصنيف (اختياري) مثلا: أجهزة" value={form.categoryAr} onChange={(e) => setForm({ ...form, categoryAr: e.target.value })} />
      <input aria-label="السعر" placeholder="السعر بالجنيه (اختياري)" inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
      <input aria-label="وصف مختصر" placeholder="وصف مختصر (اختياري)" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      <button type="button" disabled={busy} onClick={() => void addItem()}>إضافة</button>
    </div>

    <h3>العروض ({page.offers.length})</h3>
    <p className="hint">عرض بيظهر في أعلى صفحة المكان. لو حطيت تاريخ بداية ونهاية، العرض بيتشال لوحده بعد النهاية.</p>
    {page.offers.length ? <div className="facility-admin-list">{page.offers.map((offer) => <div key={offer.id} className="facility-admin-row">
      <div className="facility-row-main"><strong>{offer.titleAr}</strong><span className={`facility-badge${offer.isVisible ? '' : ' off'}`}>{offer.isVisible ? 'ظاهر' : 'مخفي'}</span></div>
      {offer.details && <p className="hint">{offer.details}</p>}
      <p className="hint">{offerValidity(offer) || 'من غير تاريخ نهاية'}</p>
      <div className="facility-row-actions">
        <button type="button" disabled={busy} onClick={() => void toggleOffer(offer)}>{offer.isVisible ? 'إخفاء' : 'إظهار'}</button>
        <button type="button" className="danger-button" disabled={busy} onClick={() => void removeOffer(offer)}>حذف</button>
      </div>
    </div>)}</div> : <p className="hint">مفيش عروض دلوقتي.</p>}

    <h3>إضافة عرض</h3>
    <div className="facility-add">
      <input aria-label="عنوان العرض" placeholder="مثلا: خصم 10% على التحاليل" value={offerForm.titleAr} onChange={(e) => setOfferForm({ ...offerForm, titleAr: e.target.value })} />
      <input aria-label="تفاصيل العرض" placeholder="تفاصيل (اختياري)" value={offerForm.details} onChange={(e) => setOfferForm({ ...offerForm, details: e.target.value })} />
      <label>من <input aria-label="بداية العرض" type="date" value={offerForm.startsOn} onChange={(e) => setOfferForm({ ...offerForm, startsOn: e.target.value })} /></label>
      <label>لحد <input aria-label="نهاية العرض" type="date" value={offerForm.endsOn} onChange={(e) => setOfferForm({ ...offerForm, endsOn: e.target.value })} /></label>
      <button type="button" disabled={busy} onClick={() => void addOffer()}>إضافة العرض</button>
    </div>

    {msg && <p role="status">{msg}</p>}
  </div>;
}
