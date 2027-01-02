'use client';

import { useCallback, useState } from 'react';
import { useCancelledRead } from '../_lib/use-cancelled-read';
import { mediaBase } from '../_lib/media-base';
import { shrinkImage } from '../_lib/shrink-image';
import DatePicker from './DatePicker';

type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: unknown }>;

/** The ad spaces, in the order the panel shows them. */
export type Placement = 'SEARCH_TOP' | 'HOME_BANNER' | 'HOME_CHIPS_BANNER';
export const PLACEMENTS: Placement[] = ['SEARCH_TOP', 'HOME_BANNER', 'HOME_CHIPS_BANNER'];
/** The switch that has to be on before a space draws anything at all. */
export const PLACEMENT_SWITCH: Record<Placement, string> = {
  SEARCH_TOP: 'ADS_SEARCH_TOP',
  HOME_BANNER: 'ADS_HOME_BANNER',
  HOME_CHIPS_BANNER: 'ADS_HOME_CHIPS_BANNER',
};

type SwitchRow = { key: string; labelAr: string; descriptionAr: string; isEnabled: boolean; updatedAt: string | null };
export type AdRow = {
  id: string;
  placement: Placement;
  titleAr: string;
  linkUrl: string;
  imageUrl: string;
  width: number;
  height: number;
  smallUrl: string | null;
  startsOn: string | null;
  endsOn: string | null;
  isActive: boolean;
  position: number;
  byteSize: number;
};

export const PLACEMENT_AR: Record<Placement, string> = {
  SEARCH_TOP: 'فوق نتائج البحث',
  HOME_BANNER: 'بانر داخل أقسام الصفحة الرئيسية',
  HOME_CHIPS_BANNER: 'بانر تحت الكلمات السريعة',
};
const WIDE_EDGE = 1400;
const SMALL_EDGE = 640;

type Picked = { data: string; mimeType: string; width: number; height: number };

/**
 * One place for every switch this release added, and the ad spaces those switches turn on. Each switch says what it
 * does in one sentence, so the owner can decide without reading code: with a switch off, the public site is exactly
 * what it was.
 */
export default function GrowthPanel({ call }: { call: Call }) {
  const [switches, setSwitches] = useState<SwitchRow[]>([]);
  const [ads, setAds] = useState<AdRow[]>([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const [s, a] = await Promise.all([call('/manage/features', 'GET', undefined, signal), call('/manage/ads', 'GET', undefined, signal)]);
      if (signal?.aborted) return;
      if (s.ok) setSwitches(Array.isArray(s.data) ? (s.data as SwitchRow[]) : []);
      if (a.ok) setAds((a.data as { items?: AdRow[] }).items ?? []);
    },
    [call],
  );
  useCancelledRead(load);

  async function flip(row: SwitchRow) {
    setBusy(row.key);
    setMsg('');
    const r = await call(`/manage/features/${row.key}`, 'PATCH', { enabled: !row.isEnabled });
    await load();
    setBusy('');
    setMsg(r.ok ? (row.isEnabled ? `اتقفل: ${row.labelAr}. الموقع رجع زي ما كان.` : `اتفتح: ${row.labelAr}.`) : 'مقدرناش نغيّر المفتاح.');
  }

  const on = (key: string) => switches.find((s) => s.key === key)?.isEnabled === true;

  return (
    <div className="growth-panel">
      <h2>المفاتيح والمساحات</h2>
      <p className="hint">
        كل حاجة جديدة في النسخة دي جاهزة ومقفولة. افتح اللي تحبه، والموقع يفضل زي ما هو بالظبط لحد ما تفتح حاجة. كل تغيير بيتسجل في سجل
        الإدارة.
      </p>
      {msg && (
        <p className="manage-message" role="status">
          {msg}
        </p>
      )}

      <section aria-label="المفاتيح">
        <h3>المفاتيح</h3>
        <div className="switch-list">
          {switches.map((row) => (
            <article className={`switch-row${row.isEnabled ? ' on' : ''}`} key={row.key}>
              <div>
                <h4>{row.labelAr}</h4>
                <p>{row.descriptionAr}</p>
              </div>
              <div className="switch-control">
                <span className={`switch-state ${row.isEnabled ? 'on' : 'off'}`}>{row.isEnabled ? 'مفتوح' : 'مقفول'}</span>
                <button
                  type="button"
                  className={row.isEnabled ? 'danger-button' : undefined}
                  onClick={() => void flip(row)}
                  disabled={busy === row.key}
                >
                  {busy === row.key ? '...' : row.isEnabled ? 'اقفله' : 'افتحه'}
                </button>
              </div>
            </article>
          ))}
        </div>
        {!switches.length && <p className="hint">جاري تحميل المفاتيح...</p>}
      </section>

      <section aria-label="مساحات الإعلانات">
        <h3>مساحات الإعلانات</h3>
        <p className="hint">
          الإعلان بيظهر بس لو مفتاح مساحته مفتوح، والإعلان نفسه شغال، والنهاردة جوه تواريخه. مفيش بيع ولا فاتورة هنا: المساحة واللافتة
          «إعلان» بس.
        </p>
        {PLACEMENTS.map((placement) => (
          <div key={placement} className="ad-placement">
            <h4>
              {PLACEMENT_AR[placement]}{' '}
              {on(PLACEMENT_SWITCH[placement]) ? (
                <span className="switch-state on">المفتاح مفتوح</span>
              ) : (
                <span className="switch-state off">المفتاح مقفول</span>
              )}
            </h4>
            {ads
              .filter((a) => a.placement === placement)
              .map((ad) => (
                <AdRowView key={ad.id} ad={ad} call={call} onChanged={load} setMsg={setMsg} />
              ))}
            <AdForm placement={placement} call={call} onSaved={load} setMsg={setMsg} />
          </div>
        ))}
      </section>
    </div>
  );
}

export function AdRowView({
  ad,
  call,
  onChanged,
  setMsg,
}: {
  ad: AdRow;
  call: Call;
  onChanged: () => Promise<void>;
  setMsg: (m: string) => void;
}) {
  const [edit, setEdit] = useState(false);
  const [form, setForm] = useState({ titleAr: ad.titleAr, linkUrl: ad.linkUrl, startsOn: ad.startsOn ?? '', endsOn: ad.endsOn ?? '' });
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  // The row fades where it is before the list is read again, so the ad leaves instead of the block blinking.
  const [leaving, setLeaving] = useState(false);

  async function save(patch: Record<string, unknown>, note?: string) {
    setBusy(true);
    setMsg('');
    const r = await call(`/manage/ads/${ad.id}`, 'PATCH', { ...patch, ...(note ? { reason: note } : {}) });
    setBusy(false);
    if (!r.ok) {
      setMsg('مقدرناش نحفظ التعديل.');
      return;
    }
    setEdit(false);
    await onChanged();
    setMsg('اتحفظ.');
  }

  async function remove() {
    if (reason.trim().length < 5) {
      setMsg('اكتب سبب الحذف (5 حروف على الأقل).');
      return;
    }
    setBusy(true);
    const r = await call(`/manage/ads/${ad.id}`, 'DELETE', { reason: reason.trim() });
    setBusy(false);
    if (!r.ok) {
      setMsg('مقدرناش نحذف.');
      return;
    }
    setLeaving(true);
    await new Promise((done) => window.setTimeout(done, 180));
    await onChanged();
    setMsg('اتحذف الإعلان.');
  }

  return (
    <article className={`ad-admin-row${leaving ? ' is-leaving' : ''}`}>
      <img src={`${mediaBase}${ad.smallUrl ?? ad.imageUrl}`} alt={ad.titleAr} width={160} height={90} loading="lazy" />
      <div className="ad-admin-body">
        <strong>{ad.titleAr}</strong>
        <p className="hint" dir="ltr">
          {ad.linkUrl}
        </p>
        <p className="hint">
          {ad.startsOn ? `من ${ad.startsOn}` : 'من غير تاريخ بداية'} · {ad.endsOn ? `لحد ${ad.endsOn}` : 'من غير تاريخ نهاية'} ·{' '}
          {ad.isActive ? 'شغال' : 'موقوف'}
        </p>
        {edit && (
          <div className="ad-edit">
            <label>
              العنوان
              <input value={form.titleAr} onChange={(e) => setForm({ ...form, titleAr: e.target.value })} />
            </label>
            <label>
              اللينك
              <input dir="ltr" value={form.linkUrl} onChange={(e) => setForm({ ...form, linkUrl: e.target.value })} />
            </label>
            <label>
              من تاريخ
              <DatePicker ariaLabel="من تاريخ" value={form.startsOn} onChange={(v) => setForm({ ...form, startsOn: v })} />
            </label>
            <label>
              لحد تاريخ
              <DatePicker ariaLabel="لحد تاريخ" value={form.endsOn} onChange={(v) => setForm({ ...form, endsOn: v })} />
            </label>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void save({ titleAr: form.titleAr, linkUrl: form.linkUrl, startsOn: form.startsOn || null, endsOn: form.endsOn || null })
              }
            >
              احفظ
            </button>
            <button type="button" onClick={() => setEdit(false)}>
              إلغاء
            </button>
          </div>
        )}
        <div className="ad-actions">
          <button type="button" disabled={busy} onClick={() => void save({ isActive: !ad.isActive })}>
            {ad.isActive ? 'وقفه' : 'شغّله'}
          </button>
          <button type="button" disabled={busy} onClick={() => setEdit(!edit)}>
            {edit ? 'إغلاق التعديل' : 'تعديل'}
          </button>
          <input aria-label="سبب الحذف" placeholder="سبب الحذف" value={reason} onChange={(e) => setReason(e.target.value)} />
          <button type="button" className="danger-button" disabled={busy} onClick={() => void remove()}>
            حذف
          </button>
        </div>
      </div>
    </article>
  );
}

/** A new ad: a picture (shrunk here), a link, an optional date range, and the space it belongs to. */
export function AdForm({
  placement,
  call,
  onSaved,
  setMsg,
}: {
  placement: Placement;
  call: Call;
  onSaved: () => Promise<void>;
  setMsg: (m: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [titleAr, setTitleAr] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState('');
  const [image, setImage] = useState<Picked | null>(null);
  const [small, setSmall] = useState<Picked | null>(null);
  const [busy, setBusy] = useState(false);

  async function pick(file: File | undefined) {
    if (!file) return;
    setMsg('');
    const wide = await shrinkImage(file, WIDE_EDGE, 0.72);
    if (!wide) {
      setMsg('مش قادرين نقرأ الصورة دي.');
      return;
    }
    const thumb = await shrinkImage(file, SMALL_EDGE, 0.68);
    setImage(wide);
    setSmall(thumb);
  }

  async function save() {
    if (!image) {
      setMsg('اختار صورة الإعلان الأول.');
      return;
    }
    setBusy(true);
    setMsg('');
    const r = await call('/manage/ads', 'POST', {
      placement,
      titleAr,
      linkUrl,
      startsOn: startsOn || null,
      endsOn: endsOn || null,
      image,
      ...(small ? { small } : {}),
    });
    setBusy(false);
    if (!r.ok) {
      setMsg('مقدرناش نحفظ الإعلان. اتأكد من العنوان واللينك والصورة.');
      return;
    }
    setOpen(false);
    setTitleAr('');
    setLinkUrl('');
    setStartsOn('');
    setEndsOn('');
    setImage(null);
    setSmall(null);
    await onSaved();
    setMsg('اتحفظ الإعلان. هيظهر بس لو مفتاح المساحة دي مفتوح.');
  }

  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)}>
        إعلان جديد في المساحة دي
      </button>
    );
  return (
    <div className="ad-form">
      <label>
        عنوان الإعلان
        <input value={titleAr} onChange={(e) => setTitleAr(e.target.value)} maxLength={120} />
      </label>
      <label>
        اللينك (يبدأ بـ https) <input dir="ltr" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://" />
      </label>
      <label>
        من تاريخ (اختياري)
        <DatePicker ariaLabel="من تاريخ (اختياري)" value={startsOn} onChange={setStartsOn} />
      </label>
      <label>
        لحد تاريخ (اختياري)
        <DatePicker ariaLabel="لحد تاريخ (اختياري)" value={endsOn} onChange={setEndsOn} />
      </label>
      <label>
        الصورة
        <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => void pick(e.target.files?.[0])} />
      </label>
      {image && (
        <p className="hint">
          الصورة اتجهزت: {image.width}×{image.height}
          {small ? ` · نسخة الموبايل ${small.width}×${small.height}` : ''}
        </p>
      )}
      <div className="ad-actions">
        <button type="button" onClick={() => void save()} disabled={busy || !titleAr.trim() || !linkUrl.trim()}>
          {busy ? 'جاري الحفظ...' : 'احفظ الإعلان'}
        </button>
        <button type="button" onClick={() => setOpen(false)}>
          إلغاء
        </button>
      </div>
    </div>
  );
}
