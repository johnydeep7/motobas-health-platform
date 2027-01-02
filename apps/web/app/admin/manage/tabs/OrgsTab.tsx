'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ORG_TYPES, ORG_STATUS, ORG_SOURCE, ORG_FILTERS, ROLES } from '../labels';
import { DeleteBtn, ReasonBtn, EditBtn, parseMapLink, withLocation, errOf } from '../shared';
import { api } from '../shared';
import type { Json, Gov, Branch, Org, MedSvc, Doctor, Member } from '../types';
import PasswordAction from '../../../_components/PasswordAction';
import { BOOKING_MODE_AR, bookingModeLabelAr } from '../../../_lib/labels';
import { PlaceName } from '../../../_lib/place-name';
import { formatPrice } from '../../../_lib/facility';
import { doctorName } from '../../../_lib/names';
import { FacilityFile } from './FacilityFile';

/** What the list needs beyond the row: where the facility came from, and how much it has been used. */
export type OrgSummary = {
  id: string;
  source: string;
  sourceAt: string | null;
  claimStatus: string | null;
  bookings: number;
  lastBookingAt: string | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;
/** Twenty rows a page: the list is 159 facilities, and one scroll that long is not a list anyone reads. */
const PAGE_SIZE = 20;

/**
 * The list as the owner asked to read it: a search box and four ways to cut it. The source and the usage are asked
 * for beside the list, so a row whose summary never arrived still shows in every filter except the two that need the
 * number, instead of disappearing from a list he thinks is complete.
 */
export function filterOrgs<
  T extends {
    id: string;
    name: string;
    type?: string;
    specialtyAr?: string | null;
    verificationStatus: string;
    createdAt?: string;
    branches: { village?: { nameAr: string } }[];
  },
>(orgs: T[], summary: Record<string, OrgSummary | undefined>, q: string, filter: string, now = Date.now(), type = ''): T[] {
  const needle = q.trim();
  const searched = needle
    ? orgs.filter((o) => [o.name, o.specialtyAr ?? '', ...o.branches.map((b) => b.village?.nameAr ?? '')].some((v) => v.includes(needle)))
    : orgs;
  // The kind is a filter like the others: a pharmacy and a lab are not the same row to look through, and the list
  // mixes every kind in one place.
  const rows = type ? searched.filter((o) => o.type === type) : searched;
  if (filter === 'PENDING') return rows.filter((o) => o.verificationStatus === 'PENDING');
  if (filter === 'MOST_BOOKED') return [...rows].sort((a, b) => (summary[b.id]?.bookings ?? 0) - (summary[a.id]?.bookings ?? 0));
  if (filter === 'INACTIVE')
    return rows.filter((o) => {
      const last = summary[o.id]?.lastBookingAt;
      return !last || now - new Date(last).getTime() > 30 * DAY_MS;
    });
  // «الأحدث إضافة» is the API's own order; sorting here as well keeps it true after a filter has cut the list.
  return [...rows].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
}

const addedFmt = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'long', year: 'numeric' });
const addedDay = (iso: string | null | undefined) => (iso ? addedFmt.format(new Date(iso)) : '—');
/** A count, or a dash when the summary never arrived, in the digits the rest of the panel prints. */
const countAr = (n: number | undefined) => (typeof n === 'number' ? n.toLocaleString('ar-EG') : '—');

export function OrgsTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [orgs, setOrgs] = useState<Org[]>([]);
  // A read that failed is not an empty list: the two are drawn apart, and this is what tells them apart.
  const [orgsErr, setOrgsErr] = useState('');
  // A facility that was just deleted stays for the length of one fade, so the row leaves instead of the list blinking.
  const [leaving, setLeaving] = useState<string[]>([]);
  const [places, setPlaces] = useState<Gov[]>([]);
  const [medSvcs, setMedSvcs] = useState<MedSvc[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  // «المنشأة الجديدة تبدأ إزاي»: the platform's own answer, read from «قواعد المنصة» and shown where facilities are
  // added, because that is where the question comes up. Empty means the read has not come back yet.
  const [newPolicy, setNewPolicy] = useState<'AUTO' | 'CONFIRM' | ''>('');
  const [policySaving, setPolicySaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    type: 'CLINIC',
    status: 'UNVERIFIED',
    acceptance: '' as '' | 'AUTO' | 'CONFIRM',
    withBranch: false,
    villageId: '',
    branchName: '',
    addressLine: '',
    phone: '',
    withOwner: false,
    ownerEmail: '',
    ownerName: '',
    ownerPassword: '',
  });
  const [expanded, setExpanded] = useState('');
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('NEWEST');
  const [orgType, setOrgType] = useState('');
  const [page, setPage] = useState(1);
  const [summary, setSummary] = useState<Record<string, OrgSummary | undefined>>({});
  const [fileId, setFileId] = useState('');
  const [members, setMembers] = useState<Member[]>([]);
  const [memberForm, setMemberForm] = useState({ email: '', displayName: '', role: 'RECEPTION', branchId: '', reason: '' });
  const load = useCallback(async () => {
    const [o, p, ms, dc, sm, rules] = await Promise.all([
      api('/manage/organizations'),
      api('/manage/places'),
      api('/manage/medical-services'),
      api('/manage/doctors'),
      api('/manage/organizations/summary'),
      api('/manage/rules'),
    ]);
    if (rules.ok) {
      const value = (rules.data as { newFacilityBookingAcceptance?: { value?: string } }).newFacilityBookingAcceptance?.value;
      setNewPolicy(value === 'CONFIRM' ? 'CONFIRM' : 'AUTO');
    }
    if (sm.ok && Array.isArray(sm.data)) {
      const rows = sm.data as OrgSummary[];
      setSummary(Object.fromEntries(rows.map((r) => [r.id, r])));
    }
    if (o.ok) {
      setOrgs(o.data as Org[]);
      setOrgsErr('');
    } else setOrgsErr('مقدرتش أجيب المنشآت. جرّب تحديث الصفحة.');
    if (p.ok) setPlaces(p.data as Gov[]);
    if (ms.ok) setMedSvcs(ms.data as MedSvc[]);
    if (dc.ok) setDoctors(dc.data as Doctor[]);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  // A row that fades out asks for a re-read 180ms later. If the screen is gone by then the timer is cleared, so no
  // request is left running against a page nobody is looking at.
  const rowTimers = useRef<number[]>([]);
  useEffect(() => () => rowTimers.current.forEach((t) => window.clearTimeout(t)), []);
  const allVillages = places.flatMap((g) => g.districts.flatMap((d) => d.villages.map((v) => ({ ...v, district: d.nameAr }))));
  /**
   * The platform's answer for new facilities, saved from the screen where they are created. Existing facilities are not
   * touched: the value decides what the next one opens with, nothing else.
   */
  async function saveNewPolicy(next: 'AUTO' | 'CONFIRM') {
    setPolicySaving(true);
    const r = await api('/manage/rules', 'PATCH', { newFacilityBookingAcceptance: next });
    setPolicySaving(false);
    if (!r.ok) {
      setMsg(errOf(r.data as Json));
      return;
    }
    setNewPolicy(next);
    setMsg(
      next === 'CONFIRM'
        ? 'المنشآت الجديدة بقت تبدأ بطلب حجز. المنشآت الموجودة زي ما هي، ومفيش حجز اتغير.'
        : 'المنشآت الجديدة بقت تبدأ بحجز مباشر: المريض يختار ميعاد من المواعيد المنشورة والميعاد يتأكد على طول.',
    );
  }
  async function createOrg() {
    const body: Json = { name: form.name, type: form.type, status: form.status };
    // Left empty, the facility follows the platform's answer; chosen here, this facility's policy is its own from the
    // first moment, before any service exists to fall back on.
    if (form.acceptance) body.bookingAcceptance = form.acceptance;
    if (form.withBranch)
      body.branch = { villageId: form.villageId, name: form.branchName, addressLine: form.addressLine, phone: form.phone || undefined };
    if (form.withOwner)
      body.owner = { email: form.ownerEmail, displayName: form.ownerName || undefined, temporaryPassword: form.ownerPassword || undefined };
    const r = await api('/manage/organizations', 'POST', body);
    if (!r.ok) {
      setMsg(errOf(r.data as Json));
      return;
    }
    const d = r.data as { owner?: { temporaryPassword?: string } | null };
    setMsg(`تم إنشاء المنشأة.${d.owner?.temporaryPassword ? ` كلمة مرور مؤقت للمالك: ${d.owner.temporaryPassword} (يظهر مرة واحدة)` : ''}`);
    setForm({ ...form, name: '', ownerEmail: '', ownerPassword: '' });
    void load();
  }
  async function loadMembers(orgId: string) {
    const r = await api(`/manage/organizations/${orgId}/members`);
    if (r.ok) setMembers(r.data as Member[]);
  }
  // «ملف المنشأة» takes the whole section rather than opening a drawer: it is a page of history, and the list stays
  // one click behind it.
  if (fileId) return <FacilityFile orgId={fileId} onBack={() => setFileId('')} />;
  const shown = filterOrgs(orgs, summary, q, filter, Date.now(), orgType);
  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  // The page number is kept while the list shrinks under it (a facility deleted on the last page), so the screen
  // shows the last page that still has rows instead of an empty one.
  const current = Math.min(page, pages);
  const pageRows = shown.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  return (
    <>
      <h2>إضافة منشأة جديدة</h2>
      <div className="manage-panel" data-new-facility-default style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {/* A plain div with the select's own aria-label, not a wrapping <label>: the panel keeps this section in the page
            after it is left, and a wrapping label is one more label found by its text, here and by a screen reader. */}
        <div>
          <strong>المنشأة الجديدة بتبدأ بـ:</strong>{' '}
          <select
            aria-label="المنشأة الجديدة بتبدأ بـ"
            value={newPolicy}
            disabled={policySaving || newPolicy === ''}
            onChange={(e) => void saveNewPolicy(e.target.value === 'CONFIRM' ? 'CONFIRM' : 'AUTO')}
          >
            <option value="AUTO">حجز مباشر: المريض يختار ميعاد من المواعيد المنشورة، والميعاد يتأكد على طول</option>
            <option value="CONFIRM">طلب حجز: المريض يختار اليوم بس، والعيادة تأكد الميعاد</option>
          </select>
        </div>
        {newPolicy === 'CONFIRM' ? (
          <p className="hint" role="status" data-new-facility-warning>
            <strong>تنبيه:</strong> المريض مش هيشوف ميعاد في المنشآت الجديدة. هيختار اليوم بس، والحجز يفضل غير مؤكد لحد ما العيادة تأكده. ده
            عكس وعد ميعاد (ميعاد مؤكد على طول)، فسيبه كده بس لو ده اللي انت عايزه فعلًا.
          </p>
        ) : (
          <p className="hint">ده اللي بيطبق على أي منشأة تتضاف من هنا أو تسجل نفسها. المنشآت الموجودة مش بتتغير.</p>
        )}
      </div>
      <div className="manage-panel" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <input
          aria-label="اسم المنشأة"
          id="orgs-create-name"
          placeholder="اسم المنشأة"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          style={{ padding: 8 }}
        />
        <select aria-label="النوع" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
          {Object.entries(ORG_TYPES).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select aria-label="الحالة" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
          <option value="UNVERIFIED">غير موثقة (تحتاج مراجعة)</option>
          <option value="VERIFIED">موثقة</option>
        </select>
        <select
          aria-label="قبول الحجز"
          value={form.acceptance}
          onChange={(e) => setForm({ ...form, acceptance: e.target.value as '' | 'AUTO' | 'CONFIRM' })}
        >
          <option value="">قبول الحجز: زي الافتراضي ({newPolicy === 'CONFIRM' ? 'طلب حجز' : 'حجز مباشر'})</option>
          <option value="AUTO">قبول الحجز: حجز مباشر</option>
          <option value="CONFIRM">قبول الحجز: طلب حجز (العيادة تأكد الميعاد)</option>
        </select>
        <label>
          <input type="checkbox" checked={form.withBranch} onChange={(e) => setForm({ ...form, withBranch: e.target.checked })} /> إضافة فرع
        </label>
        {form.withBranch && (
          <>
            <select aria-label="القرية" value={form.villageId} onChange={(e) => setForm({ ...form, villageId: e.target.value })}>
              <option value="">اختار القرية</option>
              {allVillages.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.nameAr} (مركز {v.district})
                </option>
              ))}
            </select>
            <input
              aria-label="اسم الفرع"
              placeholder="اسم الفرع"
              value={form.branchName}
              onChange={(e) => setForm({ ...form, branchName: e.target.value })}
              style={{ padding: 8 }}
            />
            <input
              aria-label="العنوان"
              placeholder="العنوان"
              value={form.addressLine}
              onChange={(e) => setForm({ ...form, addressLine: e.target.value })}
              style={{ padding: 8 }}
            />
            <input
              aria-label="تليفون الفرع"
              placeholder="تليفون الفرع (اختياري)"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              style={{ padding: 8 }}
            />
          </>
        )}
        <label>
          <input type="checkbox" checked={form.withOwner} onChange={(e) => setForm({ ...form, withOwner: e.target.checked })} /> إضافة حساب
          مالك
        </label>
        {form.withOwner && (
          <>
            <input
              aria-label="إيميل المالك"
              placeholder="إيميل المالك"
              value={form.ownerEmail}
              onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })}
              style={{ padding: 8 }}
            />
            <input
              aria-label="اسم المالك"
              placeholder="اسم المالك (اختياري)"
              value={form.ownerName}
              onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
              style={{ padding: 8 }}
            />
            <input
              aria-label="كلمة مرور مؤقت"
              placeholder="كلمة مرور مؤقت (اختياري، 12 حرف+؛ لو سيبته فاضي النظام يولد واحد)"
              value={form.ownerPassword}
              onChange={(e) => setForm({ ...form, ownerPassword: e.target.value })}
              style={{ padding: 8 }}
            />
          </>
        )}
        <button type="button" className="admin-submit" onClick={() => void createOrg()}>
          إنشاء المنشأة
        </button>
      </div>
      <h2>المنشآت ({orgs.length})</h2>
      <div className="manage-panel result-meta" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <input
          aria-label="بحث في المنشآت"
          placeholder="بحث بالاسم أو التخصص أو القرية"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          style={{ padding: 8, flex: 1, minWidth: 200 }}
        />
        <select
          aria-label="نوع المنشأة"
          value={orgType}
          onChange={(e) => {
            setOrgType(e.target.value);
            setPage(1);
          }}
          style={{ padding: 8 }}
        >
          <option value="">كل الأنواع</option>
          {Object.entries(ORG_TYPES).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
        {ORG_FILTERS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={filter === key ? 'admin-submit' : undefined}
            aria-pressed={filter === key}
            onClick={() => {
              setFilter(key);
              setPage(1);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="hint">
        {shown.length.toLocaleString('ar-EG')} من {orgs.length.toLocaleString('ar-EG')} منشأة
      </p>
      {pages > 1 ? (
        <div className="manage-panel result-meta" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button type="button" onClick={() => setPage(Math.max(1, current - 1))} disabled={current === 1}>
            السابق
          </button>
          <span className="hint">
            صفحة {current.toLocaleString('ar-EG')} من {pages.toLocaleString('ar-EG')}
          </span>
          <button type="button" onClick={() => setPage(Math.min(pages, current + 1))} disabled={current === pages}>
            التالي
          </button>
        </div>
      ) : null}
      {orgsErr ? (
        <p className="manage-message" role="alert">
          {orgsErr}
        </p>
      ) : null}
      {!orgsErr && orgs.length === 0 ? (
        <div className="empty-state" data-orgs-empty>
          <h3>مفيش منشآت لسه</h3>
          <p>أول منشأة تضيفها بتبدأ غير موثقة، وبتظهر في الدليل بعد المراجعة.</p>
          <button
            type="button"
            onClick={() => {
              const field = document.getElementById('orgs-create-name');
              if (field && typeof field.focus === 'function') field.focus();
            }}
          >
            ضيف أول منشأة
          </button>
        </div>
      ) : null}
      <div className="results-list">
        {pageRows.map((o) => (
          <article className={`result-card${leaving.includes(o.id) ? ' is-leaving' : ''}`} key={o.id}>
            <h2>
              {o.name}{' '}
              <span className="result-type">
                {ORG_TYPES[o.type] ?? o.type}
                {o.specialtyAr ? ` · ${o.specialtyAr}` : ''} · {ORG_STATUS[o.verificationStatus] ?? o.verificationStatus}
              </span>
            </h2>
            <p className="hint">
              اتضافت {addedDay(summary[o.id]?.sourceAt ?? o.createdAt)} · {ORG_SOURCE[summary[o.id]?.source ?? 'UNKNOWN']} · الحجوزات:{' '}
              {countAr(summary[o.id]?.bookings)} · آخر حجز: {addedDay(summary[o.id]?.lastBookingAt)}
            </p>
            <p className="hint">
              التثبيت في أول النتائج: {o.isFeatured ? 'مثبتة، وبتظهر عليها علامة «إعلان» لما مفتاح التثبيت يكون مفتوح' : 'مش مثبتة'}
            </p>
            <p>
              الدفع الأونلاين: {o.paymentDestination === 'PLATFORM' ? 'على حساب المنصة' : o.paymentAccount ? 'على حساب العيادة' : 'كاش فقط'}{' '}
              · الأعضاء: {o._count.memberships.toLocaleString('ar-EG')}
            </p>
            <ClinicPlanCard org={o} reload={load} setMsg={setMsg} />
            <BookingAcceptance org={o} reload={load} setMsg={setMsg} />
            <CancelWindow org={o} reload={load} setMsg={setMsg} />
            <QueueSwitch org={o} reload={load} setMsg={setMsg} />
            <FollowUpsSwitch org={o} reload={load} setMsg={setMsg} />
            <AttachmentsSwitch org={o} reload={load} setMsg={setMsg} />
            <ClinicModules org={o} reload={load} setMsg={setMsg} />
            <div className="result-meta" style={{ flexWrap: 'wrap' }}>
              <button type="button" className="admin-submit" onClick={() => setFileId(o.id)}>
                ملف المنشأة
              </button>
              <ReasonBtn
                label={o.isFeatured ? 'شيل التثبيت' : 'ثبّتها في الأول'}
                onRun={async () => {
                  const r = await api(`/manage/organizations/${o.id}`, 'PATCH', { isFeatured: !o.isFeatured });
                  if (!r.ok) return errOf(r.data as Json);
                  setMsg(
                    o.isFeatured
                      ? 'اتشال التثبيت.'
                      : 'اتثبتت في أول النتائج. العلامة «إعلان» بتظهر بس لما مفتاح التثبيت مفتوح في «المفاتيح والمساحات».',
                  );
                  void load();
                  return '';
                }}
              />
              <ReasonBtn
                label={o.verificationStatus === 'SUSPENDED' ? 'إعادة التفعيل' : 'توثيق'}
                onRun={async (reason) => {
                  const wasSuspended = o.verificationStatus === 'SUSPENDED';
                  const r = await api(`/manage/organizations/${o.id}/status`, 'POST', { status: 'VERIFIED', reason });
                  if (!r.ok) return errOf(r.data as Json);
                  // Approval is also what puts the place in the directory, so the message says which of the two happened:
                  // a new place listed, or the place already in the directory linked to this facility.
                  const listing = (r.data as { listing?: { created: boolean; listingName: string } | null }).listing;
                  setMsg(
                    wasSuspended
                      ? `تمت إعادة التفعيل: المنشأة رجعت موثقة وبتستقبل حجوزات${listing ? `، ومربوطة بـ«${listing.listingName}» في الدليل` : ''}.`
                      : `تم التوثيق${listing ? (listing.created ? `، واتضاف «${listing.listingName}» للدليل.` : `، واتربط بـ«${listing.listingName}» اللي في الدليل.`) : '.'} تحت، جنب كل عضو، تقدر تحدد كلمة مرور المالك دلوقتي.`,
                  );
                  setExpanded(o.id);
                  void loadMembers(o.id);
                  void load();
                  return '';
                }}
              />
              <ReasonBtn
                label="إيقاف"
                danger
                onRun={async (reason) => {
                  const r = await api(`/manage/organizations/${o.id}/status`, 'POST', { status: 'SUSPENDED', reason });
                  if (!r.ok) return errOf(r.data as Json);
                  const hidden = (r.data as { listingsHidden?: number }).listingsHidden ?? 0;
                  setMsg(
                    `تم الإيقاف: المكان مش هيستقبل حجوزات إلكترونية. صفحته في الدليل فضلت شغالة، والحجوزات القائمة زي ما هي.${hidden ? ' واتشال من الدليل.' : ''}`,
                  );
                  void load();
                  return '';
                }}
              />
              <ReasonBtn
                label="رفض"
                danger
                onRun={async (reason) => {
                  const r = await api(`/manage/organizations/${o.id}/status`, 'POST', { status: 'REJECTED', reason });
                  if (!r.ok) return errOf(r.data as Json);
                  const hidden = (r.data as { listingsHidden?: number }).listingsHidden ?? 0;
                  setMsg(`تم الرفض: المكان مش هيستقبل حجوزات.${hidden ? ' واتشال من الدليل.' : ''}`);
                  void load();
                  return '';
                }}
              />
              <EditBtn
                clearable={['specialtyAr']}
                fields={[
                  { key: 'name', label: 'الاسم', value: o.name },
                  { key: 'type', label: 'النوع', value: o.type, type: 'select', options: Object.entries(ORG_TYPES) },
                  { key: 'specialtyAr', label: 'التخصص (القسم في الدليل)', value: o.specialtyAr ?? '' },
                ]}
                onSave={async (c, reason) => {
                  // An emptied section is a decision: it goes out as null, not as an empty string the API would keep.
                  const body: Record<string, unknown> = { ...c };
                  if (body.specialtyAr === '') body.specialtyAr = null;
                  const r = await api(`/manage/organizations/${o.id}`, 'PATCH', body);
                  if (!r.ok) return errOf(r.data as Json);
                  setMsg('اتحفظ التعديل.');
                  void load();
                  return '';
                }}
              />{' '}
              <DeleteBtn
                name={o.name}
                onDelete={async (reason) => {
                  const r = await api(`/manage/organizations/${o.id}`, 'DELETE', { reason, confirmName: o.name });
                  if (!r.ok) return errOf(r.data as Json);
                  setMsg('اتحذفت المنشأة.');
                  setLeaving((prev) => [...prev, o.id]);
                  // The row fades first, then the list is read again; deleting on top of the fade would take the row
                  // away before the eye had caught which row it was.
                  rowTimers.current.push(window.setTimeout(() => void load(), 180));
                  return '';
                }}
              />
              <button
                type="button"
                onClick={() => {
                  setExpanded(expanded === o.id ? '' : o.id);
                  void loadMembers(o.id);
                }}
              >
                {expanded === o.id ? 'إخفاء التفاصيل' : 'الفروع والأعضاء'}
              </button>
            </div>
            {expanded === o.id && (
              <div style={{ borderTop: '1px solid #dce5e9', marginTop: 8, paddingTop: 8 }}>
                <h3>الفروع</h3>
                {o.branches.map((b) => (
                  <div key={b.id} style={{ border: '1px solid #e3e9ec', borderRadius: 8, padding: 8, marginBottom: 8 }}>
                    <p>
                      <strong>{b.name}</strong> · {b.village.nameAr} · {b.addressLine} · {b.isActive ? 'مفعّل' : 'غير مفعّل'}
                      {' · '}واتساب: {b.whatsappEnabled === false ? 'مقفول' : b.whatsappNumber ? b.whatsappNumber : 'تليفون الفرع'}
                    </p>
                    <div className="result-meta">
                      <EditBtn
                        small
                        fields={[
                          { key: 'name', label: 'اسم الفرع', value: b.name },
                          { key: 'addressLine', label: 'العنوان', value: b.addressLine },
                          { key: 'phone', label: 'التليفون', value: b.phone },
                          {
                            key: 'whatsappNumber',
                            label: 'رقم واتساب (فاضي = تليفون الفرع لو موبايل)',
                            value: b.whatsappNumber ?? '',
                          },
                          { key: 'directions', label: 'الوصف/الاتجاهات', value: b.directions },
                          { key: 'mapUrl', label: 'الموقع على الخريطة: الصق لينك جوجل ماب أو إحداثيات', value: '' },
                        ]}
                        onSave={async (c) => {
                          const w = withLocation(c);
                          if (w.error) return w.error;
                          const r = await api(`/manage/organizations/${o.id}/branches/${b.id}`, 'PATCH', w.body);
                          if (!r.ok) return errOf(r.data as Json);
                          setMsg('اتحفظ التعديل.');
                          void load();
                          return '';
                        }}
                      />{' '}
                      {/* «واتساب»: the switch that hides the branch's WhatsApp buttons everywhere it appears. */}
                      <button
                        type="button"
                        style={{ fontSize: 12, padding: '4px 8px' }}
                        onClick={async () => {
                          const r = await api(`/manage/organizations/${o.id}/branches/${b.id}`, 'PATCH', {
                            whatsappEnabled: b.whatsappEnabled === false,
                          });
                          if (!r.ok) return setMsg(errOf(r.data as Json));
                          setMsg(b.whatsappEnabled === false ? 'زرار الواتساب رجع يظهر.' : 'زرار الواتساب اتقفل للفرع ده.');
                          void load();
                        }}
                      >
                        {b.whatsappEnabled === false ? 'شغّل واتساب' : 'اقفل واتساب'}
                      </button>{' '}
                      <DeleteBtn
                        small
                        name={b.name}
                        onDelete={async (reason) => {
                          const r = await api(`/manage/organizations/${o.id}/branches/${b.id}`, 'DELETE', { reason, confirmName: b.name });
                          if (!r.ok) return errOf(r.data as Json);
                          setMsg('اتحذف الفرع.');
                          void load();
                          return '';
                        }}
                      />
                    </div>
                    <BranchServices branch={b} placeType={o.type} medSvcs={medSvcs} doctors={doctors} reload={load} setMsg={setMsg} />
                  </div>
                ))}
                <AddBranch orgId={o.id} villages={allVillages} reload={load} setMsg={setMsg} />
                <h3>الأعضاء</h3>
                {members.map((m) => (
                  <p key={m.id}>
                    {m.displayName} ({m.email ?? m.userId}) · {ROLES[m.role] ?? m.role}
                    {m.branchName ? ` · ${m.branchName}` : ''} · {m.status === 'ACTIVE' ? 'نشط' : m.status === 'REVOKED' ? 'موقوف' : 'مدعو'}{' '}
                    <PasswordAction
                      small
                      account={m.email ?? m.displayName}
                      onSubmit={async (body) => {
                        const r = await api(`/manage/users/${m.userId}/password`, 'POST', body);
                        if (!r.ok) return { ok: false, message: errOf(r.data as Json) };
                        return { ok: true, password: (r.data as { password?: string }).password };
                      }}
                    />{' '}
                    <ReasonBtn
                      label={m.status === 'ACTIVE' ? 'إيقاف العضو' : 'تفعيل العضو'}
                      danger={m.status === 'ACTIVE'}
                      onRun={async (reason) => {
                        const r = await api(`/manage/organizations/${o.id}/members/${m.id}/status`, 'POST', {
                          status: m.status === 'ACTIVE' ? 'REVOKED' : 'ACTIVE',
                          reason,
                        });
                        if (!r.ok) return errOf(r.data as Json);
                        void loadMembers(o.id);
                        return '';
                      }}
                    />
                  </p>
                ))}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <input
                    aria-label="إيميل العضو"
                    placeholder="إيميل العضو"
                    value={memberForm.email}
                    onChange={(e) => setMemberForm({ ...memberForm, email: e.target.value })}
                    style={{ padding: 6 }}
                  />
                  <input
                    aria-label="اسم العضو"
                    placeholder="الاسم (لحساب جديد)"
                    value={memberForm.displayName}
                    onChange={(e) => setMemberForm({ ...memberForm, displayName: e.target.value })}
                    style={{ padding: 6 }}
                  />
                  <select
                    aria-label="الدور"
                    value={memberForm.role}
                    onChange={(e) => setMemberForm({ ...memberForm, role: e.target.value })}
                  >
                    {Object.entries(ROLES).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="الفرع"
                    value={memberForm.branchId}
                    onChange={(e) => setMemberForm({ ...memberForm, branchId: e.target.value })}
                  >
                    <option value="">كل الفروع</option>
                    {o.branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                  <input
                    aria-label="سبب الإضافة"
                    placeholder="سبب الإضافة (5 حروف+)"
                    value={memberForm.reason}
                    onChange={(e) => setMemberForm({ ...memberForm, reason: e.target.value })}
                    style={{ padding: 6 }}
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const r = await api(`/manage/organizations/${o.id}/members`, 'POST', {
                        email: memberForm.email,
                        displayName: memberForm.displayName || undefined,
                        role: memberForm.role,
                        branchId: memberForm.branchId || undefined,
                        reason: memberForm.reason,
                      });
                      if (!r.ok) {
                        setMsg(errOf(r.data as Json));
                        return;
                      }
                      const d = r.data as { temporaryPassword?: string };
                      setMsg(`اتضاف العضو.${d.temporaryPassword ? ` كلمة مرور مؤقت: ${d.temporaryPassword} (يظهر مرة واحدة)` : ''}`);
                      setMemberForm({ email: '', displayName: '', role: 'RECEPTION', branchId: '', reason: '' });
                      void loadMembers(o.id);
                    }}
                  >
                    إضافة عضو
                  </button>
                </div>
              </div>
            )}
          </article>
        ))}
      </div>
    </>
  );
}

/** The three levels, in the order the clinic climbs them. */
const CLINIC_PLANS = ['FREE', 'TIER_1', 'TIER_2'] as const;
/**
 * What the card says before the panel has written anything else. These mirror the API's own defaults on purpose: a read
 * that fails must leave the card exactly as it was, not blank.
 */
const CLINIC_PLAN_AR: Record<string, string> = {
  FREE: 'مجاني',
  TIER_1: 'المستوى الأول',
  TIER_2: 'المستوى الثاني',
};
const CLINIC_PLAN_FEATURES_AR: Record<string, string> = {
  FREE: 'مدرج في الدليل وبيستقبل حجز، من غير تقارير ولا بيانات.',
  TIER_1: 'تقارير العيادة وبياناتها، وسجل الزيارات.',
  TIER_2: 'كل اللي في المستوى الأول، وكمان اللي بييجي بعد ما المكان يكبر.',
};
type PlanLevelView = { plan: string; nameAr: string; featuresAr: string; priceText?: string | null };
const defaultLevels = (): PlanLevelView[] =>
  CLINIC_PLANS.map((plan) => ({
    plan,
    nameAr: CLINIC_PLAN_AR[plan],
    featuresAr: CLINIC_PLAN_FEATURES_AR[plan],
  }));

/**
 * «خطة العيادة»: what the clinic pays for, on its own card and in its own section.
 *
 * It opens and closes the clinic's reports and its data. It is not one of the switches that decide what may be
 * collected on a patient: those stay where they are, they stay closed by default, and this choice cannot open them.
 * Every change is written to the audit log with the reason typed here.
 *
 * The names, the lines under them and the monthly price are not written here: they come from «خطط العيادة والتجربة»,
 * so renaming a level changes this card and the sentence a clinic reads when its reports are closed, in one save.
 */
export function ClinicPlanCard({ org, reload, setMsg }: { org: Org; reload: () => void; setMsg: (m: string) => void }) {
  const current = org.plan ?? 'FREE';
  const [plan, setPlan] = useState(current);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [levels, setLevels] = useState<PlanLevelView[]>(defaultLevels);
  // The price of each level's package, read from the stage that sells it: the level carries the words, the stage carries
  // the number, and this screen shows them together so no package is named here without what it costs.
  const [stagePrices, setStagePrices] = useState<Record<string, string>>({});
  useEffect(() => setPlan(current), [current]);
  useEffect(() => {
    void (async () => {
      const [r, stageRows] = await Promise.all([api('/manage/plan-settings'), api('/manage/plan-stages')]);
      if (r.ok) {
        const rows = (r.data as { levels?: PlanLevelView[] }).levels;
        if (Array.isArray(rows) && rows.length) setLevels(rows);
      }
      if (stageRows.ok) {
        const rows = (stageRows.data as { stages?: { plan: string | null; priceText?: string }[] }).stages ?? [];
        setStagePrices(
          Object.fromEntries(rows.filter((row) => row.plan && row.priceText).map((row) => [row.plan as string, row.priceText as string])),
        );
      }
    })();
  }, []);
  const levelOf = (key: string) => levels.find((level) => level.plan === key) ?? defaultLevels().find((level) => level.plan === key)!;
  const chosen = levelOf(plan);
  async function save() {
    if (plan === current) {
      setMsg('الخطة زي ما هي. اختار مستوى تاني لو عايز تغيّرها.');
      return;
    }
    setBusy(true);
    const r = await api(`/manage/organizations/${org.id}/plan`, 'PATCH', { plan, reason: reason.trim() || undefined });
    setBusy(false);
    if (!r.ok) {
      setMsg(errOf(r.data as Json));
      return;
    }
    setMsg(
      plan === 'FREE'
        ? `اتظبطت: العيادة رجعت لخطة «${chosen.nameAr}» — التقارير والبيانات اتقفلت، والعيادة لسه مدرجة وبتستقبل حجز.`
        : `اتظبطت: خطة العيادة بقت «${chosen.nameAr}» — ${chosen.featuresAr}`,
    );
    setReason('');
    reload();
  }
  return (
    <div className="clinic-plan" data-clinic-plan={org.id}>
      <strong>خطة العيادة:</strong>
      <label>
        <select aria-label={`خطة العيادة — ${org.name}`} value={plan} onChange={(e) => setPlan(e.target.value as typeof plan)}>
          {levels.map((level) => (
            <option key={level.plan} value={level.plan}>
              {level.nameAr} — {level.featuresAr}
              {stagePrices[level.plan] ? ` — ${stagePrices[level.plan]}` : ''}
            </option>
          ))}
        </select>
      </label>
      <input
        aria-label={`سبب تغيير الخطة — ${org.name}`}
        placeholder="سبب التغيير (اختياري)"
        value={reason}
        maxLength={300}
        onChange={(e) => setReason(e.target.value)}
        style={{ minWidth: 180, padding: 6 }}
      />
      <button type="button" className="admin-submit" disabled={busy || plan === current} onClick={() => void save()}>
        حفظ الخطة
      </button>
      <span className="hint">
        الخطة بتفتح وتقفل تقارير العيادة وبياناتها. مش من ضمن مفاتيح جمع بيانات المرضى، ومش بتفتح أي حاجة منها. كل تغيير بيتسجل في سجل
        المراجعة. الأسماء والمزايا بتتعدل من «خطط العيادة والتجربة»، وسعر الباقة ومفتاح إظهار الأسعار من «المراحل والميزات».
      </span>
    </div>
  );
}

/**
 * The one switch the owner actually uses: does a booking at this facility confirm instantly, or wait for the clinic?
 *
 * The state is read from the services themselves, never from a stored label, so it cannot claim something the services
 * do not do. Services that disagree are shown as exactly that, and choosing a state resolves all of them in one call.
 */
export function BookingAcceptance({ org, reload, setMsg }: { org: Org; reload: () => void; setMsg: (m: string) => void }) {
  const [busy, setBusy] = useState(false);
  const modes = org.branches
    .flatMap((b) => b.services)
    .filter((s) => s.bookingMode === 'DIRECT' || s.bookingMode === 'REQUEST')
    .map((s) => s.bookingMode);
  const auto = modes.length > 0 && modes.every((m) => m === 'DIRECT');
  const confirm = modes.length > 0 && modes.every((m) => m === 'REQUEST');
  async function set(acceptance: 'AUTO' | 'CONFIRM') {
    setBusy(true);
    const r = await api(`/manage/organizations/${org.id}/booking-acceptance`, 'PATCH', { acceptance });
    setBusy(false);
    if (!r.ok) {
      setMsg(errOf(r.data as Json));
      return;
    }
    const n = (r.data as { servicesChanged?: number }).servicesChanged ?? 0;
    setMsg(
      acceptance === 'AUTO' ? `اتظبطت: الحجز بقى يتأكد فورًا على ${n} خدمة.` : `اتظبطت: الحجز بقى طلب بيتأكد من العيادة على ${n} خدمة.`,
    );
    reload();
  }
  return (
    <div className="booking-acceptance" data-booking-acceptance={org.id}>
      <strong>قبول الحجز:</strong>
      <button type="button" disabled={busy} aria-pressed={auto} className={auto ? 'chip on' : 'chip'} onClick={() => void set('AUTO')}>
        تلقائي
      </button>
      <button
        type="button"
        disabled={busy}
        aria-pressed={confirm}
        className={confirm ? 'chip on' : 'chip'}
        onClick={() => void set('CONFIRM')}
      >
        يحتاج تأكيد من العيادة
      </button>
      <span className="hint">
        {auto
          ? 'المريض بياخد ميعاد مؤكد على طول، من المواعيد اللي العيادة نشرتها.'
          : confirm
            ? 'المريض مش هيشوف ميعاد: هيختار اليوم بس، والاستقبال لازم يأكد الميعاد، ولحد ما يأكده الحجز مش مؤكد.'
            : modes.length
              ? 'الخدمات مختلفة دلوقتي: فيه خدمات بتتأكد فورًا وفيه بتستنى تأكيد. اختار واحد يطبق على كل الخدمات.'
              : 'مفيش خدمة بتستقبل حجز على المنشأة دي.'}
      </span>
    </div>
  );
}

/**
 * «الإلغاء قبل الميعاد»: how late this clinic's patients can still cancel or move their own booking from the site.
 *
 * The default is two hours for a clinic that never chose, so the empty field is a real answer and says so. The clinic's
 * own cancel from «شاشة اليوم» is never subject to this window, and the server refuses a late patient cancel whether
 * or not the screen offered the button.
 */
/**
 * «وحدات العيادة»: what this clinic does, and which of the two modules it gets.
 *
 * The kind comes first, because a module whose kind does not match can never be open. Each module then has its own
 * switch, and the platform switch of the same name (`MODULE_DENTAL`, `MODULE_PHYSIO` in «المفاتيح والمساحات») sits above
 * both: closing that one closes the module at every clinic without touching a single clinic's choice.
 */
export function ClinicModules({ org, reload, setMsg }: { org: Org; reload: () => void; setMsg: (m: string) => void }) {
  const [busy, setBusy] = useState('');
  const kind = org.clinicKind ?? null;

  async function setKind(next: 'DENTAL' | 'PHYSIO' | null) {
    setBusy('kind');
    const r = await api(`/manage/organizations/${org.id}/clinic-kind`, 'PATCH', { kind: next });
    setBusy('');
    if (!r.ok) {
      setMsg(errOf(r.data as Json));
      return;
    }
    setMsg(
      next === null
        ? 'اتشال نوع العيادة، والوحدتين اتقفلوا معاه.'
        : `نوع العيادة بقى «${next === 'DENTAL' ? 'أسنان' : 'علاج طبيعي'}». افتح الوحدة اللي تحتها لو عايزها تشتغل.`,
    );
    reload();
  }

  async function setModule(module: 'DENTAL' | 'PHYSIO', enabled: boolean) {
    setBusy(module);
    const r = await api(`/manage/organizations/${org.id}/modules`, 'PATCH', { module, enabled });
    setBusy('');
    if (!r.ok) {
      setMsg(errOf(r.data as Json));
      return;
    }
    setMsg(
      enabled
        ? `اتفتحت وحدة ${module === 'DENTAL' ? 'الأسنان' : 'العلاج الطبيعي'} للعيادة دي. اتأكد إن مفتاحها العام مفتوح كمان في «المفاتيح والمساحات».`
        : 'اتقفلت الوحدة: شاشتها وبياناتها مخفية عند العيادة.',
    );
    reload();
  }

  const moduleButton = (module: 'DENTAL' | 'PHYSIO', label: string, on: boolean) => (
    <button
      type="button"
      disabled={busy === module || kind !== module}
      aria-pressed={on}
      className={on ? 'chip on' : 'chip'}
      title={kind !== module ? 'حدد نوع العيادة الأول' : undefined}
      onClick={() => void setModule(module, !on)}
    >
      {label}: {on ? 'مفتوحة' : 'مقفولة'}
    </button>
  );

  return (
    <div className="clinic-modules" data-clinic-modules={org.id}>
      <strong>وحدات العيادة:</strong>
      <span className="inline-actions">
        <button
          type="button"
          disabled={busy === 'kind'}
          aria-pressed={kind === null}
          className={kind === null ? 'chip on' : 'chip'}
          onClick={() => void setKind(null)}
        >
          من غير نوع
        </button>
        <button
          type="button"
          disabled={busy === 'kind'}
          aria-pressed={kind === 'DENTAL'}
          className={kind === 'DENTAL' ? 'chip on' : 'chip'}
          onClick={() => void setKind('DENTAL')}
        >
          عيادة أسنان
        </button>
        <button
          type="button"
          disabled={busy === 'kind'}
          aria-pressed={kind === 'PHYSIO'}
          className={kind === 'PHYSIO' ? 'chip on' : 'chip'}
          onClick={() => void setKind('PHYSIO')}
        >
          عيادة علاج طبيعي
        </button>
      </span>
      <span className="inline-actions">
        {moduleButton('DENTAL', 'وحدة الأسنان', org.moduleDental === true)}
        {moduleButton('PHYSIO', 'وحدة العلاج الطبيعي', org.modulePhysio === true)}
      </span>
      <span className="hint">
        {kind === null
          ? 'حدد نوع العيادة الأول، وبعده افتح وحدتها. النوع لوحده مش بيفتح حاجة.'
          : 'الوحدة بتظهر في شاشة العيادة كبطاقة لوحدها، والمفتاح العام ليها في «المفاتيح والمساحات» لازم يكون مفتوح كمان.'}
      </span>
    </div>
  );
}

export function CancelWindow({ org, reload, setMsg }: { org: Org; reload: () => void; setMsg: (m: string) => void }) {
  const current = org.cancelCutoffHours ?? null;
  const [hours, setHours] = useState(current === null ? '' : String(current));
  const [busy, setBusy] = useState(false);
  async function save() {
    const trimmed = hours.trim();
    const value = trimmed === '' ? null : Number(trimmed);
    if (value !== null && (!Number.isInteger(value) || value < 0 || value > 168)) {
      setMsg('اكتب عدد ساعات صحيح من ٠ لـ ١٦٨، أو سيب الخانة فاضية للافتراضي (ساعتين).');
      return;
    }
    setBusy(true);
    const r = await api(`/manage/organizations/${org.id}/cancel-cutoff`, 'PATCH', { hours: value });
    setBusy(false);
    if (!r.ok) {
      setMsg(errOf(r.data as Json));
      return;
    }
    setMsg(
      value === null
        ? 'اتظبطت: المنشأة رجعت للافتراضي — المريض يقدر يلغي لحد ساعتين قبل الميعاد.'
        : `اتظبطت: المريض يقدر يلغي أو يغيّر الميعاد لحد ${value} ساعة قبل الزيارة. العيادة تقدر تلغي في أي وقت.`,
    );
    reload();
  }
  return (
    <div className="cancel-window" data-cancel-window={org.id}>
      <strong>الإلغاء قبل الميعاد:</strong>
      <label>
        المريض يقدر يلغي من الموقع لحد{' '}
        <input
          aria-label={`ساعات الإلغاء قبل الميعاد — ${org.name}`}
          inputMode="numeric"
          placeholder="٢ (افتراضي)"
          value={hours}
          onChange={(e) => setHours(e.target.value)}
          style={{ width: 90, padding: 6 }}
        />{' '}
        ساعة قبل الزيارة
      </label>
      <button type="button" className="admin-submit" disabled={busy} onClick={() => void save()}>
        حفظ
      </button>
      <span className="hint">
        {current === null ? 'دلوقتي على الافتراضي: ساعتين. سيب الخانة فاضية وحفظ لو عايز ترجع للافتراضي.' : `مظبوطة على ${current} ساعة.`}{' '}
        العيادة تقدر تلغي الحجز في أي وقت من غير ما القاعدة دي تمنعها.
      </span>
    </div>
  );
}

export function AddBranch({
  orgId,
  villages,
  reload,
  setMsg,
}: {
  orgId: string;
  villages: { id: string; nameAr: string; district: string }[];
  reload: () => void;
  setMsg: (m: string) => void;
}) {
  const [f, setF] = useState({ villageId: '', name: '', addressLine: '', phone: '', mapUrl: '' });
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
      <select aria-label="قرية الفرع الجديد" value={f.villageId} onChange={(e) => setF({ ...f, villageId: e.target.value })}>
        <option value="">قرية الفرع الجديد</option>
        {villages.map((v) => (
          <option key={v.id} value={v.id}>
            {v.nameAr} (مركز {v.district})
          </option>
        ))}
      </select>
      <input
        aria-label="اسم الفرع الجديد"
        placeholder="اسم الفرع"
        value={f.name}
        onChange={(e) => setF({ ...f, name: e.target.value })}
        style={{ padding: 6 }}
      />
      <input
        aria-label="عنوان الفرع الجديد"
        placeholder="العنوان"
        value={f.addressLine}
        onChange={(e) => setF({ ...f, addressLine: e.target.value })}
        style={{ padding: 6 }}
      />
      <input
        aria-label="تليفون الفرع الجديد"
        placeholder="تليفون (اختياري)"
        value={f.phone}
        onChange={(e) => setF({ ...f, phone: e.target.value })}
        style={{ padding: 6 }}
      />
      <input
        aria-label="موقع الفرع الجديد"
        placeholder="الموقع: لينك جوجل ماب أو إحداثيات (اختياري)"
        value={f.mapUrl}
        onChange={(e) => setF({ ...f, mapUrl: e.target.value })}
        style={{ padding: 6 }}
      />
      <button
        type="button"
        onClick={async () => {
          const loc = f.mapUrl.trim() ? parseMapLink(f.mapUrl) : null;
          if (f.mapUrl.trim() && !loc) {
            setMsg('مش قادر أقرا الموقع من اللينك. الصق لينك طويل من جوجل ماب أو اكتب الإحداثيات كده: 31.30,30.60.');
            return;
          }
          const r = await api(`/manage/organizations/${orgId}/branches`, 'POST', {
            ...(loc ?? {}),
            villageId: f.villageId,
            name: f.name,
            addressLine: f.addressLine,
            phone: f.phone || undefined,
          });
          if (!r.ok) {
            setMsg(errOf(r.data as Json));
            return;
          }
          setMsg('اتضاف الفرع.');
          setF({ villageId: '', name: '', addressLine: '', phone: '', mapUrl: '' });
          reload();
        }}
      >
        إضافة فرع
      </button>
    </div>
  );
}

export function BranchServices({
  branch,
  placeType,
  medSvcs,
  doctors,
  reload,
  setMsg,
}: {
  branch: Branch;
  /** The facility's type: a laboratory's service is «تواصل مع المعمل», not «تواصل مع العيادة». */
  placeType?: string | null;
  medSvcs: MedSvc[];
  doctors: Doctor[];
  reload: () => void;
  setMsg: (m: string) => void;
}) {
  const [f, setF] = useState({ medicalServiceId: '', doctorId: '', bookingMode: 'DIRECT', price: '', durationMinutes: '' });
  return (
    <div style={{ marginRight: 8 }}>
      <p>
        <strong>الخدمات المعروضة:</strong>
      </p>
      {branch.services.map((s) => (
        <p key={s.id}>
          · {s.medicalService.nameAr}
          {s.doctor ? ` · د. ${doctorName(s.doctor.fullName)}` : ''} · {s.price !== null ? formatPrice(s.price, s.currency) : 'بدون سعر'} ·{' '}
          {bookingModeLabelAr(s.bookingMode, placeType)} · {s.isActive ? 'مفعّلة' : 'موقوفة'} · حجوزات: {s._count.bookings}
          {s.price !== null && (
            <>
              {' '}
              ·{' '}
              <span className={`facility-badge${s.priceVerifiedAt ? ' ok' : ' off'}`}>
                {s.priceVerifiedAt ? 'السعر مؤكد للمرضى' : 'السعر مش مؤكد'}
              </span>
            </>
          )}{' '}
          <button
            type="button"
            className="btn-small"
            onClick={async () => {
              const r = await api(`/manage/branches/${branch.id}/services/${s.id}`, 'PATCH', { priceVerified: !s.priceVerifiedAt });
              if (!r.ok) return errOf(r.data as Json);
              setMsg(s.priceVerifiedAt ? 'اتلغى تأكيد السعر، المرضى مش هيشوفوه.' : 'اتأكد السعر، المرضى هيشوفوه.');
              reload();
              return '';
            }}
          >
            {s.priceVerifiedAt ? 'إلغاء تأكيد السعر' : 'تأكيد السعر'}
          </button>{' '}
          <EditBtn
            small
            clearable={['price']}
            fields={[
              {
                key: 'bookingMode',
                label: 'طريقة الحجز',
                value: s.bookingMode,
                type: 'select',
                options: Object.keys(BOOKING_MODE_AR).map((k) => [k, bookingModeLabelAr(k, placeType)] as [string, string]),
              },
              {
                key: 'doctorId',
                label: 'الطبيب',
                value: s.doctor?.id ?? '__none',
                type: 'select',
                options: [['__none', 'بدون طبيب محدد'], ...doctors.map((d) => [d.id, d.fullName] as [string, string])],
              },
              { key: 'price', label: 'السعر', value: s.price, type: 'number' },
              { key: 'durationMinutes', label: 'المدة (دقيقة)', value: s.durationMinutes, type: 'number' },
              { key: 'capacity', label: 'السعة', value: s.capacity, type: 'number' },
            ]}
            onSave={async (c, reason) => {
              const body: Record<string, unknown> = { ...c };
              // Empty box = remove the price. The API reads null as «مفيش سعر», and a missing key as «متغيّرش».
              if (body.price === '') body.price = null;
              if (typeof body.doctorId === 'string' && body.doctorId === '__none') {
                delete body.doctorId;
                body.clearDoctor = true;
              }
              const r = await api(`/manage/branches/${branch.id}/services/${s.id}`, 'PATCH', body);
              if (!r.ok) return errOf(r.data as Json);
              setMsg('اتحفظ التعديل.');
              reload();
              return '';
            }}
          />{' '}
          <DeleteBtn
            small
            name={s.medicalService.nameAr}
            onDelete={async (reason) => {
              const r = await api(`/manage/branches/${branch.id}/services/${s.id}`, 'DELETE', {
                reason,
                confirmName: s.medicalService.nameAr,
              });
              if (!r.ok) return errOf(r.data as Json);
              setMsg('اتحذفت الخدمة من الفرع.');
              reload();
              return '';
            }}
          />
        </p>
      ))}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        <select aria-label="الخدمة" value={f.medicalServiceId} onChange={(e) => setF({ ...f, medicalServiceId: e.target.value })}>
          <option value="">اختار خدمة</option>
          {medSvcs
            .filter((m) => m.isActive)
            .map((m) => (
              <option key={m.id} value={m.id}>
                {m.nameAr}
              </option>
            ))}
        </select>
        <select aria-label="الطبيب" value={f.doctorId} onChange={(e) => setF({ ...f, doctorId: e.target.value })}>
          <option value="">بدون طبيب محدد</option>
          {doctors.map((d) => (
            <option key={d.id} value={d.id}>
              {d.fullName}
            </option>
          ))}
        </select>
        <select aria-label="طريقة الحجز" value={f.bookingMode} onChange={(e) => setF({ ...f, bookingMode: e.target.value })}>
          <option value="REQUEST">طلب يحتاج تأكيد</option>
          <option value="DIRECT">حجز مباشر</option>
          <option value="CONTACT_ONLY">تواصل فقط</option>
        </select>
        <input
          aria-label="السعر"
          placeholder="السعر"
          value={f.price}
          onChange={(e) => setF({ ...f, price: e.target.value })}
          style={{ padding: 6, width: 80 }}
        />
        <input
          aria-label="المدة بالدقائق"
          placeholder="المدة (دقيقة)"
          value={f.durationMinutes}
          onChange={(e) => setF({ ...f, durationMinutes: e.target.value })}
          style={{ padding: 6, width: 100 }}
        />
        <button
          type="button"
          onClick={async () => {
            const r = await api(`/manage/branches/${branch.id}/services`, 'POST', {
              medicalServiceId: f.medicalServiceId,
              doctorId: f.doctorId || undefined,
              bookingMode: f.bookingMode,
              price: f.price ? Number(f.price) : undefined,
              durationMinutes: f.durationMinutes ? Number(f.durationMinutes) : undefined,
            });
            if (!r.ok) {
              setMsg(errOf(r.data as Json));
              return;
            }
            setMsg('اتضافت الخدمة للفرع.');
            reload();
          }}
        >
          إضافة خدمة
        </button>
      </div>
    </div>
  );
}

/**
 * «الطابور الحي» for one clinic: the desk board, the wall screen and the patient's own turn.
 *
 * It starts closed for every clinic, because a board that shows a patient their place is a promise the desk has to keep.
 * The platform switch LIVE_QUEUE sits above this one and closes the queue everywhere at once; this is the clinic's own
 * choice, and the panel says which of the two is holding it shut.
 */
export function QueueSwitch({ org, reload, setMsg }: { org: Org; reload: () => void; setMsg: (m: string) => void }) {
  const on = org.queueEnabled === true;
  const [busy, setBusy] = useState(false);
  async function flip() {
    setBusy(true);
    const r = await api(`/manage/organizations/${org.id}/queue`, 'PATCH', { enabled: !on });
    setBusy(false);
    if (!r.ok) {
      setMsg(errOf(r.data as Json));
      return;
    }
    setMsg(
      on
        ? 'اتقفل الطابور الحي للعيادة دي: الشاشة وصفحة المريض هتقول «مقفول» من غير أي أسماء.'
        : 'اتفتح الطابور الحي: الاستقبال هيشوف كل حجوزات النهاردة وحالتها، والمريض هيشوف ترتيبه. اتأكد إن مفتاح «الطابور الحي» العام مفتوح كمان من «المفاتيح والمساحات».',
    );
    reload();
  }
  return (
    <div className="queue-switch" data-queue-switch={org.id}>
      <strong>الطابور الحي:</strong>
      <button type="button" disabled={busy} aria-pressed={on} className={on ? 'chip on' : 'chip'} onClick={() => void flip()}>
        {on ? 'مفتوح للعيادة دي' : 'مقفول'}
      </button>
      <span className="hint">
        {on
          ? 'الاستقبال بيحرّك الحالة بضغطة، والمريض بيشوف دوره. لو المفتاح العام مقفول، الشاشة هتفضل مقفولة للكل.'
          : 'مقفول: مفيش شاشة طابور ولا ترتيب للمريض عند العيادة دي.'}
      </span>
    </div>
  );
}

/**
 * «تذكير المتابعة» for one clinic: whether this clinic may put a follow-up reminder on a finished visit.
 *
 * Closed until it is opened here — the trial clinics first. The platform switch VISIT_FOLLOW_UP sits above it.
 */
export function FollowUpsSwitch({ org, reload, setMsg }: { org: Org; reload: () => void; setMsg: (m: string) => void }) {
  const on = org.followUpsEnabled === true;
  const [busy, setBusy] = useState(false);
  async function flip() {
    setBusy(true);
    const r = await api(`/manage/organizations/${org.id}/follow-ups`, 'PATCH', { enabled: !on });
    setBusy(false);
    if (!r.ok) {
      setMsg(errOf(r.data as Json));
      return;
    }
    setMsg(
      on
        ? 'اتقفل تذكير المتابعة للعيادة دي: مفيش تذكيرات جديدة، واللي متسجل مش هيتبعت.'
        : 'اتفتح تذكير المتابعة للعيادة دي. اتأكد إن مفتاح «تذكير المتابعة» العام مفتوح كمان من «المفاتيح والمساحات».',
    );
    reload();
  }
  return (
    <div className="queue-switch" data-follow-ups-switch={org.id}>
      <strong>تذكير المتابعة:</strong>
      <button type="button" disabled={busy} aria-pressed={on} className={on ? 'chip on' : 'chip'} onClick={() => void flip()}>
        {on ? 'مفتوح للعيادة دي' : 'مقفول'}
      </button>
      <span className="hint">
        {on ? 'الدكتور يحدد بعد كام يوم، والمريض بيوصله تذكير مجاني على إشعارات المتصفح.' : 'مقفول: مفيش تذكيرات متابعة عند العيادة دي.'}
      </span>
    </div>
  );
}

/**
 * «مرفقات الزيارة» for one clinic: whether this clinic may file a prescription, a lab result or a scan against a visit.
 *
 * Closed for every clinic until it is opened here — the trial clinics first. The platform switch VISIT_ATTACHMENTS sits
 * above it, and the panel says so plainly: opening this one on its own shows nothing until that one is open too.
 */
export function AttachmentsSwitch({ org, reload, setMsg }: { org: Org; reload: () => void; setMsg: (m: string) => void }) {
  const on = org.attachmentsEnabled === true;
  const [busy, setBusy] = useState(false);
  async function flip() {
    setBusy(true);
    const r = await api(`/manage/organizations/${org.id}/attachments`, 'PATCH', { enabled: !on });
    setBusy(false);
    if (!r.ok) {
      setMsg(errOf(r.data as Json));
      return;
    }
    setMsg(
      on
        ? 'اتقفلت مرفقات الزيارة للعيادة دي: مفيش رفع ولا تنزيل، والمرفقات المحفوظة مش بتتقرأ.'
        : 'اتفتحت مرفقات الزيارة للعيادة دي. اتأكد إن مفتاح «مرفقات الزيارة» العام مفتوح كمان من «المفاتيح والمساحات».',
    );
    reload();
  }
  return (
    <div className="queue-switch" data-attachments-switch={org.id}>
      <strong>مرفقات الزيارة:</strong>
      <button type="button" disabled={busy} aria-pressed={on} className={on ? 'chip on' : 'chip'} onClick={() => void flip()}>
        {on ? 'مفتوحة للعيادة دي' : 'مقفولة'}
      </button>
      <span className="hint">
        {on
          ? 'الدكتور والاستقبال يرفعوا روشتة أو تحاليل أو أشعة على الزيارة، والعيادة دي بس هي اللي تشوفها.'
          : 'مقفولة: مفيش رفع ولا عرض لمرفقات الزيارة عند العيادة دي.'}
      </span>
    </div>
  );
}
