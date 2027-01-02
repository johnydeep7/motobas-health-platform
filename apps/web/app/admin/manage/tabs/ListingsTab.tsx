'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { filterListings, hoursSummary, sourceLabel } from '../../../_lib/directory-admin';
import { KINDS, LISTING_STATUS, LISTING_STATUS_FILTERS, LISTING_VISIBILITY_FILTERS } from '../labels';
import { DeleteBtn, ReasonBtn, EditBtn, HoursBtn, parseMapLink, withLocation, errOf } from '../shared';
import { api } from '../shared';
import type { Json, Listing } from '../types';
import { PlaceName } from '../../../_lib/place-name';
import { isListingPublished } from '../listing-visibility';

export function ListingsTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [items, setItems] = useState<Listing[]>([]);
  // How the whole directory splits: linked to a facility (it takes bookings) or still a page of information. It is the
  // owner's own measure of the expansion, so it comes from the panel's answer and never from the public one.
  const [counts, setCounts] = useState<{ total: number; linked: number; unlinked: number } | null>(null);
  const [orgs, setOrgs] = useState<Array<{ id: string; name: string; branches: Array<{ id: string; name: string }> }>>([]);
  const [pick, setPick] = useState<Record<string, string>>({});
  // The branch, when the chosen facility has more than one: a place is one address, so linking it to a facility with two
  // branches is a choice nobody should make for it. One branch needs no choice, and the server names it.
  const [pickBranch, setPickBranch] = useState<Record<string, string>>({});
  const [why, setWhy] = useState<Record<string, string>>({});
  const [f, setF] = useState({
    kind: 'CLINIC',
    nameAr: '',
    specialtyAr: '',
    villageNameAr: '',
    addressText: '',
    phone: '',
    notes: '',
    sourceUrl: '',
    sourceLabel: '',
    mapUrl: '',
  });
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('ALL');
  const [showing, setShowing] = useState('ALL');
  const [bulkReason, setBulkReason] = useState('');
  const [bulkNote, setBulkNote] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  // «حوّل المكان لمنشأة»: the count comes first (a dry run that writes nothing), then the batch itself.
  const [convReason, setConvReason] = useState('');
  const [convLimit, setConvLimit] = useState('20');
  const [convNote, setConvNote] = useState('');
  const [convBusy, setConvBusy] = useState(false);
  const [convPreview, setConvPreview] = useState<string | null>(null);
  const [toggling, setToggling] = useState<Record<string, boolean>>({});
  // A place that was just deleted stays in the list for the length of one fade, so the row leaves instead of the whole
  // list blinking away under the hand that deleted it.
  const [leaving, setLeaving] = useState<string[]>([]);
  const nameRef = useRef<HTMLInputElement | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    const [r, o] = await Promise.all([api('/manage/directory-listings'), api('/manage/organizations')]);
    const rows = (r.data as { items?: unknown }).items;
    if (r.ok && Array.isArray(rows)) {
      setItems(rows as Listing[]);
      setCounts((r.data as { counts?: { total: number; linked: number; unlinked: number } }).counts ?? null);
      setErr('');
    }
    // A failed request used to leave the section saying "الأماكن (0)", which reads as an empty directory.
    else setErr(r.status === 401 ? 'الجلسة انتهت. حدّث الصفحة وسجّل الدخول تاني.' : `تعذّر تحميل الأماكن (${r.status}). جرّب تاني.`);
    if (o.ok) setOrgs(o.data as Array<{ id: string; name: string; branches: Array<{ id: string; name: string }> }>);
    setLoading(false);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const shown = useMemo(() => filterListings(items, { q, status, visible: showing }), [items, q, status, showing]);
  // Two questions, counted apart: the owner's own switch, and whether the review state is holding the place back.
  // A place is online only when the switch is on and the review does not hold it, so «ظاهر أونلاين» is the honest count.
  const online = (l: Listing) => l.isPublished !== false && isListingPublished(l.verificationStatus);
  const visible = items.filter(online).length;
  const hidden = items.length - visible;
  const inReview = items.filter((l) => l.verificationStatus === 'PENDING').length;
  const unconfirmed = items.filter((l) => l.verificationStatus === 'UNVERIFIED').length;
  // Only places nobody has confirmed yet. Confirming a place is a separate question from whether it is online, so this
  // list never touches the switch.
  const pending = shown.filter((l) => l.verificationStatus === 'UNVERIFIED');
  /**
   * The switch beside a place: it leaves the public pages, or comes back. The row answers on the tap and the API is asked
   * behind it, so nothing waits on a round trip and the list never reloads; a failure puts the row back as it was.
   */
  async function toggleVisibility(listing: Listing) {
    const was = listing.isPublished !== false;
    const next = !was;
    setItems((rows) => rows.map((row) => (row.id === listing.id ? { ...row, isPublished: next } : row)));
    setToggling((t) => ({ ...t, [listing.id]: true }));
    const r = await api(`/manage/directory-listings/${listing.id}/visibility`, 'POST', { active: next });
    setToggling((t) => ({ ...t, [listing.id]: false }));
    if (!r.ok) {
      setItems((rows) => rows.map((row) => (row.id === listing.id ? { ...row, isPublished: was } : row)));
      setMsg(errOf(r.data as Json));
      return;
    }
    setMsg(next ? `ظهر ${listing.nameAr} على الموقع.` : `اتخفى ${listing.nameAr} من الموقع، وصفحته بقت مش متاحة.`);
  }
  async function review(listing: Listing, decision: 'VERIFIED' | 'UNVERIFIED', reason: string): Promise<string> {
    const r = await api(`/directory-listings/${listing.id}/review`, 'POST', { decision, reason });
    if (!r.ok) return errOf(r.data as Json);
    setMsg(decision === 'VERIFIED' ? `اتوثّق ${listing.nameAr}.` : `رجع ${listing.nameAr} غير موثق.`);
    void load();
    return '';
  }
  /** Verifies every unverified place the filters currently show, one audited review per place. */
  async function bulkVerify() {
    const reason = bulkReason.trim();
    if (reason.length < 5) {
      setBulkNote('اكتب سبب 5 حروف على الأقل.');
      return;
    }
    const targets = pending.slice();
    if (!targets.length) return;
    setBulkBusy(true);
    setBulkNote(`جاري التوثيق 0/${targets.length}...`);
    let ok = 0;
    const failed: string[] = [];
    for (const listing of targets) {
      const r = await api(`/directory-listings/${listing.id}/review`, 'POST', { decision: 'VERIFIED', reason });
      if (r.ok) ok++;
      else failed.push(listing.nameAr);
      setBulkNote(`جاري التوثيق ${ok + failed.length}/${targets.length}...`);
    }
    setBulkBusy(false);
    setBulkNote(
      failed.length
        ? `اتوثّق ${ok} من ${targets.length}. فشل: ${failed.slice(0, 3).join('، ')}${failed.length > 3 ? ' وغيرهم' : ''}`
        : `اتوثّق ${ok} مكان.`,
    );
    setMsg(`اتوثّق ${ok} من ${targets.length} مكان من لوحة التحكم.`);
    setBulkReason('');
    void load();
  }
  /** «حوّل المكان لمنشأة»: one place, from the row it sits on. The button asks for a reason, like every other write here. */
  async function convertOne(listing: Listing, reason: string): Promise<string> {
    const r = await api(`/manage/directory-listings/${listing.id}/convert`, 'POST', { reason });
    if (!r.ok) return errOf(r.data as Json);
    setMsg(`اتحوّل ${listing.nameAr} لمنشأة: منشأة + فرع + خدمة «تواصل فقط». الحجز عليها مقفول.`);
    void load();
    return '';
  }
  /**
   * The dry run: how many facilities, branches and services a batch would make, and which places are held back because
   * their village has no row yet. It writes nothing, so it is safe to ask at any time.
   */
  async function previewConversion() {
    setConvBusy(true);
    setConvNote('');
    const r = await api('/manage/directory-listings/convert', 'POST', {
      reason: convReason.trim().length >= 5 ? convReason.trim() : 'معاينة تحويل الأماكن لمنشآت',
      dryRun: true,
    });
    setConvBusy(false);
    if (!r.ok) {
      setConvPreview(null);
      setConvNote(errOf(r.data as Json));
      return;
    }
    const d = r.data as {
      considered: number;
      ready: number;
      already: number;
      needsVillage: number;
      addressFromVillage: number;
      villagesNeeded: Array<{ villageNameAr: string; places: number }>;
    };
    setConvPreview(
      `هيتعمل ${d.ready} منشأة و${d.ready} فرع و${d.ready} خدمة افتراضية من ${d.considered} مكان · متحوّل خلاص ${d.already} · ` +
        `مش هينفع ${d.needsVillage} (قراهم ناقصة) · عنوان مبدئي من القرية ${d.addressFromVillage}` +
        (d.villagesNeeded.length ? ` · القرى الناقصة: ${d.villagesNeeded.map((v) => `${v.villageNameAr} (${v.places})`).join('، ')}` : ''),
    );
  }
  /** The batch itself: the next N places that are not facilities yet, one transaction each. */
  async function convertBatch() {
    const reason = convReason.trim();
    if (reason.length < 5) {
      setConvNote('اكتب سبب 5 حروف على الأقل.');
      return;
    }
    const limit = Number(convLimit) || 20;
    setConvBusy(true);
    setConvNote(`جاري التحويل (${limit} مكان)...`);
    const r = await api('/manage/directory-listings/convert', 'POST', { reason, limit });
    setConvBusy(false);
    if (!r.ok) {
      setConvNote(errOf(r.data as Json));
      return;
    }
    const d = r.data as {
      considered: number;
      converted: number;
      already: number;
      needsVillage: string[];
      failed: Array<{ listingName: string; error: string }>;
    };
    setConvNote(
      `اتعمل ${d.converted} منشأة (فرع + خدمة لكل واحدة) من ${d.considered} مكان` +
        (d.already ? ` · ${d.already} كان متحوّل خلاص` : '') +
        (d.needsVillage.length ? ` · ${d.needsVillage.length} محتاجين قرية: ${d.needsVillage.slice(0, 3).join('، ')}` : '') +
        (d.failed.length
          ? ` · فشل ${d.failed.length}: ${d.failed
              .slice(0, 2)
              .map((x) => x.listingName)
              .join('، ')}`
          : ''),
    );
    setMsg(`تحويل الأماكن لمنشآت: ${d.converted} منشأة جديدة، والحجز عليها مقفول (تواصل فقط).`);
    void load();
  }
  return (
    <>
      <h2>إضافة مكان</h2>
      <p>القاعدة: مصدر عام لكل مكان (لينك أو اسم المصدر). الأماكن الجديدة تبدأ غير موثقة.</p>
      <div className="manage-panel" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <select aria-label="النوع" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
          {Object.entries(KINDS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <input
          aria-label="الاسم"
          placeholder="الاسم"
          ref={nameRef}
          value={f.nameAr}
          onChange={(e) => setF({ ...f, nameAr: e.target.value })}
          style={{ padding: 8 }}
        />
        <input
          aria-label="التخصص"
          placeholder="التخصص"
          value={f.specialtyAr}
          onChange={(e) => setF({ ...f, specialtyAr: e.target.value })}
          style={{ padding: 8 }}
        />
        <input
          aria-label="القرية"
          placeholder="القرية"
          value={f.villageNameAr}
          onChange={(e) => setF({ ...f, villageNameAr: e.target.value })}
          style={{ padding: 8 }}
        />
        <input
          aria-label="العنوان"
          placeholder="العنوان (اختياري)"
          value={f.addressText}
          onChange={(e) => setF({ ...f, addressText: e.target.value })}
          style={{ padding: 8 }}
        />
        <input
          aria-label="التليفون"
          placeholder="التليفون (اختياري)"
          value={f.phone}
          onChange={(e) => setF({ ...f, phone: e.target.value })}
          style={{ padding: 8 }}
        />
        <input
          aria-label="الموقع على الخريطة"
          placeholder="الموقع: لينك جوجل ماب أو إحداثيات (اختياري)"
          value={f.mapUrl}
          onChange={(e) => setF({ ...f, mapUrl: e.target.value })}
          style={{ padding: 8 }}
        />
        <input
          aria-label="لينك المصدر"
          placeholder="لينك المصدر العام"
          value={f.sourceUrl}
          onChange={(e) => setF({ ...f, sourceUrl: e.target.value })}
          style={{ padding: 8 }}
        />
        <input
          aria-label="اسم المصدر"
          placeholder="اسم المصدر"
          value={f.sourceLabel}
          onChange={(e) => setF({ ...f, sourceLabel: e.target.value })}
          style={{ padding: 8 }}
        />
        <button
          type="button"
          onClick={async () => {
            const loc = f.mapUrl.trim() ? parseMapLink(f.mapUrl) : null;
            if (f.mapUrl.trim() && !loc) {
              setMsg('مش قادر أقرا الموقع من اللينك. الصق لينك طويل من جوجل ماب أو اكتب الإحداثيات كده: 31.30,30.60.');
              return;
            }
            const r = await api('/manage/directory-listings', 'POST', {
              ...(loc ?? {}),
              kind: f.kind,
              nameAr: f.nameAr,
              specialtyAr: f.specialtyAr,
              villageNameAr: f.villageNameAr,
              addressText: f.addressText || undefined,
              phone: f.phone || undefined,
              notes: f.notes || undefined,
              sources: [{ url: f.sourceUrl || undefined, label: f.sourceLabel || undefined }],
            });
            if (!r.ok) {
              setMsg(errOf(r.data as Json));
              return;
            }
            setMsg('اتضاف المكان (غير موثق لحد المراجعة).');
            setF({
              kind: 'CLINIC',
              nameAr: '',
              specialtyAr: '',
              villageNameAr: '',
              addressText: '',
              phone: '',
              notes: '',
              sourceUrl: '',
              sourceLabel: '',
              mapUrl: '',
            });
            void load();
          }}
        >
          إضافة
        </button>
      </div>
      <h2>{loading || err ? 'الأماكن' : `الأماكن (${items.length})`}</h2>
      {counts && (
        <p className="note" data-listing-link-counts>
          من {counts.total} مكان: {counts.linked} مربوطين بمنشأة (ممكن يتحجز منهم)، و{counts.unlinked} معلومات بس.
        </p>
      )}
      {/* An empty directory is the one state where the next step is a single button, so the section offers it here
          instead of leaving him to find the form above. It only appears when the read succeeded: a failed read says
          so in its own line and must not look like an empty list. */}
      {!loading && !err && items.length === 0 && (
        <div className="empty-state" data-listings-empty>
          <h3>مفيش أماكن لسه</h3>
          <p>أول مكان تضيفه بيبدأ غير موثق، وبيظهر للناس بعد المراجعة.</p>
          <button type="button" onClick={() => nameRef.current?.focus()}>
            ضيف أول مكان
          </button>
        </div>
      )}
      {/* Skeleton rows: the section used to show one line of text and then jump to a full list. */}
      {loading && (
        <div className="results-list" aria-busy="true" role="status" aria-label="جاري تحميل الأماكن">
          {[0, 1, 2, 3].map((i) => (
            <article className="result-card" key={i}>
              <span className="skeleton-line" style={{ width: '42%', height: 16 }} />
              <span className="skeleton-line" style={{ marginTop: 10 }} />
              <span className="skeleton-line" style={{ marginTop: 6, width: '68%' }} />
            </article>
          ))}
        </div>
      )}
      {!loading && err && (
        <div className="manage-panel" role="alert">
          <p style={{ color: '#b00', margin: 0 }}>{err}</p>
          <button type="button" onClick={() => void load()}>
            جرّب تاني
          </button>
        </div>
      )}
      {!loading && !err && (
        <>
          <p>
            الإجمالي {items.length} · ظاهر أونلاين {visible} · مخفي {hidden}
            {inReview ? ` · قيد المراجعة ${inReview}` : ''}
            {unconfirmed ? ` · لسه مش متأكد ${unconfirmed}` : ''}
          </p>
          <p className="note">
            جمب اسم كل مكان مفتاح «ظاهر أونلاين»: بيفتحه ويقفله على الموقع في دوسة واحدة، من غير ما تفتح المكان وتعدّل فيه. القفل بيشيله من
            الأماكن ومن صفحته على طول، وبيسيب حالة المراجعة زي ما هي. و«تعديل» بيفتح بياناته كلها.
          </p>
          <div className="manage-panel" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              aria-label="بحث في الأماكن"
              placeholder="دوّر بالاسم أو التخصص أو القرية أو التليفون"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              style={{ padding: 8, flex: 1, minWidth: 220 }}
            />
            <select aria-label="فلتر الحالة" value={status} onChange={(e) => setStatus(e.target.value)}>
              {LISTING_STATUS_FILTERS.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
            <select aria-label="فلتر الظهور" value={showing} onChange={(e) => setShowing(e.target.value)}>
              {LISTING_VISIBILITY_FILTERS.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
            <span className="note">ظاهر {shown.length}</span>
          </div>
          {pending.length > 0 && (
            <div
              className="manage-panel"
              style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', borderColor: '#1a7f5a' }}
            >
              <strong style={{ fontSize: 13 }}>توثيق كل اللي لسه مش متأكد منه ({pending.length})</strong>
              <input
                aria-label="سبب التوثيق الجماعي"
                placeholder="سبب التوثيق (5 حروف على الأقل)"
                value={bulkReason}
                onChange={(e) => setBulkReason(e.target.value)}
                style={{ padding: 6, flex: 1, minWidth: 220 }}
              />
              <button type="button" disabled={bulkBusy} onClick={() => void bulkVerify()}>
                {bulkBusy ? 'جاري التوثيق...' : `توثيق ${pending.length}`}
              </button>
              {bulkNote && (
                <span className="note" role="status">
                  {bulkNote}
                </span>
              )}
            </div>
          )}
          {/* «حوّل المكان لمنشأة»: the whole directory becomes facilities, in batches the owner controls. The count comes
              first and writes nothing; the batch after it converts the next N places, one transaction each. */}
          <div className="manage-panel" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <strong style={{ fontSize: 13 }}>تحويل الأماكن لمنشآت</strong>
            <input
              aria-label="سبب التحويل"
              placeholder="سبب التحويل (5 حروف على الأقل)"
              value={convReason}
              onChange={(e) => setConvReason(e.target.value)}
              style={{ padding: 6, flex: 1, minWidth: 220 }}
            />
            <input
              aria-label="عدد الأماكن في الدفعة"
              placeholder="عدد الدفعة"
              value={convLimit}
              onChange={(e) => setConvLimit(e.target.value.replace(/[^0-9]/g, ''))}
              style={{ padding: 6, width: 90 }}
            />
            <button type="button" disabled={convBusy} onClick={() => void previewConversion()}>
              {convBusy ? '...' : 'معاينة (مفيش كتابة)'}
            </button>
            <button type="button" disabled={convBusy} onClick={() => void convertBatch()}>
              {convBusy ? 'جاري التحويل...' : 'حوّل الدفعة'}
            </button>
            {(convPreview || convNote) && (
              <span className="note" role="status">
                {convNote || convPreview}
              </span>
            )}
            <span className="note" style={{ flexBasis: '100%' }}>
              كل منشأة بتتعمل بفرع وخدمة افتراضية «تواصل فقط»: مفيش حجز ومفيش رسالة بتطلع لأي رقم.
            </span>
          </div>
          <div className="results-list">
            {shown.map((l) => (
              <article
                className={`result-card${leaving.includes(l.id) ? ' is-leaving' : ''}`}
                key={l.id}
                style={l.isPublished === false && !leaving.includes(l.id) ? { opacity: 0.6 } : undefined}
              >
                <h2 style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  {l.nameAr}
                  <span className="result-type">
                    {KINDS[l.kind] ?? l.kind} · {l.specialtyAr} · {LISTING_STATUS[l.verificationStatus] ?? l.verificationStatus}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={l.isPublished !== false}
                    aria-label={`ظهور ${l.nameAr} على الموقع`}
                    className="online-switch"
                    data-on={l.isPublished !== false ? 'on' : 'off'}
                    disabled={!!toggling[l.id]}
                    onClick={() => void toggleVisibility(l)}
                  >
                    <span className="online-switch-track" aria-hidden="true">
                      <span className="online-switch-knob" />
                    </span>
                    {toggling[l.id] ? '...' : l.isPublished !== false ? 'ظاهر أونلاين' : 'مخفي'}
                  </button>
                  <button
                    type="button"
                    style={{ fontSize: 12, padding: '4px 8px' }}
                    onClick={async () => {
                      const r = await api(`/manage/directory-listings/${l.id}`, 'PATCH', {
                        isFeatured: !l.isFeatured,
                        reason: l.isFeatured ? 'شيل التثبيت من أول النتائج' : 'تثبيت المكان في أول النتائج',
                      });
                      if (!r.ok) {
                        setMsg(errOf(r.data as Json));
                        return;
                      }
                      setMsg(l.isFeatured ? 'اتشال التثبيت.' : 'اتثبت في أول نتائج تخصصه. علامة «إعلان» بتظهر بس لما مفتاح التثبيت مفتوح.');
                      void load();
                    }}
                  >
                    {l.isFeatured ? 'شيل التثبيت' : 'ثبّته في الأول'}
                  </button>
                  <EditBtn
                    small
                    needReason
                    fields={[
                      { key: 'kind', label: 'النوع', value: l.kind.toUpperCase(), type: 'select', options: Object.entries(KINDS) },
                      { key: 'nameAr', label: 'الاسم', value: l.nameAr },
                      { key: 'specialtyAr', label: 'التخصص', value: l.specialtyAr },
                      { key: 'villageNameAr', label: 'القرية', value: l.villageNameAr },
                      { key: 'addressText', label: 'العنوان', value: l.addressText },
                      { key: 'phone', label: 'التليفون', value: l.phone },
                      { key: 'mapUrl', label: 'الموقع على الخريطة: الصق لينك جوجل ماب أو إحداثيات', value: '' },
                      { key: 'notes', label: 'ملاحظات', value: l.notes },
                    ]}
                    clearable={['addressText', 'phone', 'notes']}
                    onSave={async (c, reason) => {
                      const w = withLocation(c);
                      if (w.error) return w.error;
                      // The name, the section and the village are columns the place cannot be without, so they are not
                      // clearable. The address, the phone and the notes can be emptied: an emptied box goes as null and
                      // the place shows without them, the same way it shows when they were never filled.
                      const body = {
                        ...w.body,
                        ...(c.addressText === '' ? { addressText: null } : {}),
                        ...(c.phone === '' ? { phone: null } : {}),
                        ...(c.notes === '' ? { notes: null } : {}),
                      };
                      const r = await api(`/manage/directory-listings/${l.id}`, 'PATCH', { ...body, reason });
                      if (!r.ok) return errOf(r.data as Json);
                      setMsg('اتحفظ التعديل.');
                      void load();
                      return '';
                    }}
                  />
                </h2>
                <p>
                  {l.villageNameAr}
                  {l.addressText ? ` · ${l.addressText}` : ''}
                  {l.phone ? ` · ${l.phone}` : ''}
                </p>
                <p>
                  {l.organization ? (
                    <span className="result-type">
                      مربوط بمنشأة: {l.organization.name}
                      {l.branch ? ` · الفرع: ${l.branch.name}` : ''}
                    </span>
                  ) : (
                    <span className="note">مش مربوط بمنشأة (معلومات بس، مش بيتحجز منه).</span>
                  )}
                </p>
                {!l.organization && (
                  <p>
                    <ReasonBtn label="حوّل المكان لمنشأة" onRun={(reason) => convertOne(l, reason)} />
                  </p>
                )}
                <ListingSources listing={l} />
                <p className="note">المواعيد: {hoursSummary(l.hours)}</p>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', margin: '8px 0' }}>
                  <select aria-label="المنشأة" value={pick[l.id] ?? ''} onChange={(e) => setPick({ ...pick, [l.id]: e.target.value })}>
                    <option value="">اختار المنشأة...</option>
                    {orgs.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name}
                        {l.nameAr && o.name.includes(l.nameAr) ? ' (تشابه في الاسم)' : ''}
                      </option>
                    ))}
                  </select>
                  {(() => {
                    // Only a facility with more than one branch asks which one: with one, the server names it.
                    const branches = orgs.find((o) => o.id === pick[l.id])?.branches ?? [];
                    if (branches.length < 2) return null;
                    return (
                      <select
                        aria-label="الفرع"
                        value={pickBranch[l.id] ?? ''}
                        onChange={(e) => setPickBranch({ ...pickBranch, [l.id]: e.target.value })}
                      >
                        <option value="">اختار الفرع...</option>
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    );
                  })()}
                  <input
                    aria-label="سبب الربط"
                    placeholder="سبب الربط (5 حروف+)"
                    value={why[l.id] ?? ''}
                    onChange={(e) => setWhy({ ...why, [l.id]: e.target.value })}
                    style={{ padding: 6 }}
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const reason = (why[l.id] ?? '').trim();
                      if (!pick[l.id]) {
                        setMsg('اختار المنشأة الأول.');
                        return;
                      }
                      if ((orgs.find((o) => o.id === pick[l.id])?.branches?.length ?? 0) > 1 && !pickBranch[l.id]) {
                        setMsg('المنشأة دي أكتر من فرع: اختار الفرع اللي المكان ده.');
                        return;
                      }
                      if (reason.length < 5) {
                        setMsg('اكتب سبب 5 حروف على الأقل.');
                        return;
                      }
                      const r = await api(`/manage/directory-listings/${l.id}/link`, 'POST', {
                        organizationId: pick[l.id],
                        ...(pickBranch[l.id] ? { branchId: pickBranch[l.id] } : {}),
                        reason,
                      });
                      if (!r.ok) {
                        setMsg(errOf(r.data as Json));
                        return;
                      }
                      setMsg('اتربط المكان بالمنشأة. صفحة المكان هتعرض مواعيدها المتاحة.');
                      setPick({ ...pick, [l.id]: '' });
                      setPickBranch({ ...pickBranch, [l.id]: '' });
                      setWhy({ ...why, [l.id]: '' });
                      void load();
                    }}
                  >
                    ربط بمنشأة
                  </button>
                  {l.organization && (
                    <button
                      type="button"
                      className="danger-button"
                      onClick={async () => {
                        const reason = (why[l.id] ?? '').trim();
                        if (reason.length < 5) {
                          setMsg('اكتب سبب 5 حروف على الأقل قبل فك الربط.');
                          return;
                        }
                        const r = await api(`/manage/directory-listings/${l.id}/unlink`, 'POST', { reason });
                        if (!r.ok) {
                          setMsg(errOf(r.data as Json));
                          return;
                        }
                        setMsg('اتفك الربط. المكان رجع معلومات بس.');
                        setWhy({ ...why, [l.id]: '' });
                        void load();
                      }}
                    >
                      فك الربط
                    </button>
                  )}
                </div>
                <div className="result-meta">
                  {(l.verificationStatus === 'VERIFIED' || l.verificationStatus === 'UNVERIFIED') && (
                    <ReasonBtn
                      label={l.verificationStatus === 'VERIFIED' ? 'إرجاع لغير موثق' : 'توثيق'}
                      onRun={(reason) => review(l, l.verificationStatus === 'VERIFIED' ? 'UNVERIFIED' : 'VERIFIED', reason)}
                    />
                  )}
                  <HoursBtn listing={l} setMsg={setMsg} onSaved={() => void load()} />
                  <DeleteBtn
                    name={l.nameAr}
                    onDelete={async (reason) => {
                      const r = await api(`/manage/directory-listings/${l.id}`, 'DELETE', { reason, confirmName: l.nameAr });
                      if (!r.ok) return errOf(r.data as Json);
                      setMsg('اتحذف المكان.');
                      setLeaving((prev) => [...prev, l.id]);
                      // The row fades first, then the list is read again; deleting on top of the fade would take the
                      // row away before the eye had caught which row it was.
                      window.setTimeout(() => void load(), 180);
                      return '';
                    }}
                  />
                </div>
              </article>
            ))}
          </div>
          {shown.length === 0 && <p className="manage-message">مفيش مكان مطابق للبحث أو الفلتر.</p>}
        </>
      )}
    </>
  );
}

export function ListingSources({ listing }: { listing: Listing }) {
  const sources = listing.sources ?? [];
  if (!sources.length) return <p className="note">مفيش مصادر مسجلة للمكان ده.</p>;
  return (
    <p className="note" style={{ wordBreak: 'break-word' }}>
      المصادر:{' '}
      {sources.map((s, i) => (
        <span key={`${s.url ?? s.label ?? ''}-${i}`}>
          {s.label ? `${s.label} ` : ''}
          {s.url ? (
            <a href={s.url} target="_blank" rel="noreferrer noopener" title={s.url}>
              {sourceLabel(s.url)}
            </a>
          ) : (
            'بدون لينك'
          )}
          {i < sources.length - 1 ? ' · ' : ''}
        </span>
      ))}
    </p>
  );
}
