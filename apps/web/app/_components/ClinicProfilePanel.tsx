'use client';

import { useCallback, useEffect, useState } from 'react';
import { clinicPath, mapLink as osmLink } from '../_lib/safe-links';

type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: unknown }>;
type HourBlock = { weekday: number; opensAt: string; closesAt: string };
type Profile = {
  organization: { id: string; name: string; description: string | null; logoUrl: string | null };
  branch: {
    id: string;
    name: string;
    addressLine: string;
    phone: string | null;
    directions: string | null;
    latitude: number | null;
    longitude: number | null;
    photoUrls: string[];
    hours: HourBlock[];
  };
};

type SubmissionState = {
  review: boolean;
  pending: { id: string; createdAt: string; note: string | null } | null;
  lastDecision: { id: string; status: 'APPROVED' | 'REJECTED'; reason: string | null; decidedAt: string | null; changed: boolean } | null;
};

const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const pad = (n: number) => String(n).padStart(2, '0');
const toTime = (v: string) => (/^\d{2}:\d{2}$/.test(v) ? v : '');

/** Reads a point out of a Google Maps / OpenStreetMap link, or a plain "lat, lng" pair. Returns null when there is none. */
export function parseCoords(text: string): { lat: number; lng: number } | null {
  const patterns = [
    /@(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)/,
    /!3d(-?\d{1,3}\.\d+)!4d(-?\d{1,3}\.\d+)/,
    /[?&](?:q|query|ll|center)=(-?\d{1,3}\.\d+)(?:,|%2C)(-?\d{1,3}\.\d+)/i,
    /#map=\d+\/(-?\d{1,3}\.\d+)\/(-?\d{1,3}\.\d+)/,
    /^(-?\d{1,3}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})$/,
  ];
  for (const re of patterns) {
    const m = text.trim().match(re);
    if (m) {
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
    }
  }
  return null;
}

/**
 * The clinic fills in its own public page: a short intro, a logo link, photo links, opening hours and its point on the map.
 * Nothing here is required; whatever is left empty simply does not appear for patients.
 */
export default function ClinicProfilePanel({
  call,
  organizationId,
  branchId,
  placeWord = 'العيادة',
}: {
  call: Call;
  organizationId: string;
  branchId: string;
  placeWord?: string;
}) {
  const base = `/organizations/${organizationId}/branches/${branchId}/profile`;
  const [loading, setLoading] = useState(true);
  const [intro, setIntro] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [directions, setDirections] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [mapLink, setMapLink] = useState('');
  const [dayHours, setDayHours] = useState<Array<Array<{ from: string; to: string }>>>(
    Array.from({ length: 7 }, () => [
      { from: '', to: '' },
      { from: '', to: '' },
    ]),
  );
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState('');
  // While the owner has review on, saving sends a request instead of publishing. Off, this stays empty and the panel
  // behaves exactly as it always has.
  const [submission, setSubmission] = useState<SubmissionState | null>(null);
  const [note, setNote] = useState('');

  const apply = useCallback((p: Profile) => {
    setIntro(p.organization.description ?? '');
    setAddress(p.branch.addressLine ?? '');
    setPhone(p.branch.phone ?? '');
    setLogoUrl(p.organization.logoUrl ?? '');
    setDirections(p.branch.directions ?? '');
    setLat(p.branch.latitude === null ? '' : String(p.branch.latitude));
    setLng(p.branch.longitude === null ? '' : String(p.branch.longitude));
    const next = Array.from({ length: 7 }, () => [
      { from: '', to: '' },
      { from: '', to: '' },
    ]);
    for (const h of p.branch.hours) {
      const slots = next[h.weekday];
      const free = slots.find((s) => !s.from);
      if (free) {
        free.from = h.opensAt;
        free.to = h.closesAt;
      }
    }
    setDayHours(next);
    setSaved(p.organization.name);
  }, []);

  const submissionBase = `${base}-submission`;
  const loadSubmission = useCallback(
    async (signal?: AbortSignal) => {
      const r = await call(submissionBase, 'GET', undefined, signal);
      if (signal?.aborted) return;
      if (r.ok) setSubmission(r.data as SubmissionState);
    },
    [call, submissionBase],
  );

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const [r] = await Promise.all([call(base, 'GET', undefined, signal), loadSubmission(signal)]);
      if (signal?.aborted) return;
      if (r.ok) apply(r.data as Profile);
      else setMsg(`مقدرناش نحمّل بيانات ${placeWord}.`);
      setLoading(false);
    },
    [call, base, apply, loadSubmission, placeWord],
  );
  // The panel is dropped as the desk moves between sections: both of its reads go with it.
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  function useMapLink() {
    setMsg('');
    const found = parseCoords(mapLink);
    if (!found) {
      setMsg('مش قادرين نقرأ الموقع من اللينك. افتح المكان على جوجل مابس وانسخ اللينك من فوق، أو اكتب الإحداثيات زي 31.5204, 30.9500.');
      return;
    }
    setLat(found.lat.toFixed(6));
    setLng(found.lng.toFixed(6));
    setMsg(`اتقرأ الموقع: ${found.lat.toFixed(4)}, ${found.lng.toFixed(4)}. اضغط حفظ عشان يظهر للجمهور.`);
  }

  async function save() {
    setMsg('');
    const latNum = lat.trim() === '' ? null : Number(lat);
    const lngNum = lng.trim() === '' ? null : Number(lng);
    if ((latNum === null) !== (lngNum === null)) {
      setMsg('حدد الموقع بالكامل أو امسحه بالكامل.');
      return;
    }
    if (latNum !== null && (!Number.isFinite(latNum) || Math.abs(latNum) > 90 || !Number.isFinite(lngNum!) || Math.abs(lngNum!) > 180)) {
      setMsg('الإحداثيات غير صحيحة.');
      return;
    }
    if (address.trim().length < 2) {
      setMsg('اكتب عنوان المكان. العنوان هو أهم حاجة جوجل بيستخدمها عشان الناس تلاقيك.');
      return;
    }
    if (phone.trim() !== '' && !/^[0-9+ ]{6,20}$/.test(phone.trim())) {
      setMsg('التليفون لازم يكون أرقام بس، من 6 لـ20 رقم.');
      return;
    }
    const hours: HourBlock[] = [];
    for (let d = 0; d < 7; d++) {
      for (const s of dayHours[d]) {
        if (!s.from && !s.to) continue;
        if (!s.from || !s.to) {
          setMsg(`كمّل وقت ${DAYS[d]} أو امسحه.`);
          return;
        }
        if (toTime(s.from) === '' || toTime(s.to) === '') {
          setMsg(`وقت ${DAYS[d]} غير صحيح.`);
          return;
        }
        if (s.to <= s.from) {
          setMsg(`وقت الإغلاق يوم ${DAYS[d]} لازم يكون بعد الفتح.`);
          return;
        }
        hours.push({ weekday: d, opensAt: s.from, closesAt: s.to });
      }
    }
    setBusy(true);
    // Review on: the values go to the owner as a request, and the page keeps showing what he approved last.
    if (submission?.review) {
      const r = await call(submissionBase, 'POST', {
        organization: { description: intro.trim() === '' ? null : intro.trim(), logoUrl: logoUrl.trim() === '' ? null : logoUrl.trim() },
        branch: {
          addressLine: address.trim(),
          phone: phone.trim() === '' ? null : phone.trim(),
          directions: directions.trim() === '' ? null : directions.trim(),
          latitude: latNum,
          longitude: lngNum,
          hours,
        },
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      setBusy(false);
      if (r.ok) {
        setNote('');
        await loadSubmission();
        setMsg('طلبك اتبعت للمراجعة. صفحة المكان هتفضل زي ما هي لحد ما الإدارة توافق.');
      } else setMsg('مقدرناش نبعت الطلب. راجع البيانات وجرّب تاني.');
      return;
    }
    const r = await call(base, 'PATCH', {
      organizationDescription: intro.trim() === '' ? null : intro.trim(),
      addressLine: address.trim(),
      phone: phone.trim() === '' ? null : phone.trim(),
      logoUrl: logoUrl.trim() === '' ? null : logoUrl.trim(),
      directions: directions.trim() === '' ? null : directions.trim(),
      latitude: latNum,
      longitude: lngNum,
      hours,
    });
    setBusy(false);
    if (r.ok) {
      apply(r.data as Profile);
      setMsg(`اتحفظ. البيانات دي ظاهرة دلوقتي للي يفتح صفحة ${placeWord}.`);
    } else setMsg('مقدرناش نحفظ. راجع البيانات وجرّب تاني.');
  }

  const setSlot = (day: number, idx: number, key: 'from' | 'to', value: string) =>
    setDayHours((cur) => cur.map((slots, d) => (d === day ? slots.map((s, i) => (i === idx ? { ...s, [key]: value } : s)) : slots)));

  if (loading)
    return (
      <div className="manage-message">
        <p>جاري تحميل البيانات...</p>
      </div>
    );

  // Built only from two real coordinates; anything else leaves the link out entirely.
  const mapHref = osmLink(lat, lng);

  return (
    <div className="manage-message">
      <h2>بيانات {placeWord}</h2>
      <p className="hint">
        دي البيانات اللي المرضى بيشوفوها على صفحة {placeWord}: تعريف بسيط، صور، مواعيد العمل، ومكانها على الخريطة. أي خانة تسيبها فاضية مش
        هتظهر للناس.
      </p>
      {saved && (
        <p className="hint">
          الفرع: <strong>{saved}</strong>
        </p>
      )}

      <label className="field-label" htmlFor="intro">{`تعريف ${placeWord} (اختياري)`}</label>
      <textarea
        id="intro"
        value={intro}
        onChange={(e) => setIntro(e.target.value)}
        maxLength={1200}
        rows={4}
        className="cp-area"
        placeholder="مثلا: عيادة باطنة وأطفال، فريق من 3 أطباء، ومعمل تحاليل داخل العيادة."
      />

      <label className="field-label" htmlFor="address">
        عنوان المكان
      </label>
      <input
        id="address"
        value={address}
        onChange={(e) => setAddress(e.target.value)}
        maxLength={300}
        placeholder="مثلا: شارع الجمهورية، أمام مسجد النور"
        className="cp-full"
      />
      <p className="hint">العنوان والتليفون دول اللي جوجل بيعرضهم في نتيجة البحث، فاكتبهم زي ما المرضى يعرفوهم.</p>

      <label className="field-label" htmlFor="phone">
        تليفون المكان
      </label>
      <input
        id="phone"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        inputMode="tel"
        dir="ltr"
        placeholder="01000000000"
        className="cp-full"
      />

      <label className="field-label" htmlFor="logo">
        لينك شعار المكان: لينك يبدأ بـ https
      </label>
      <input
        id="logo"
        value={logoUrl}
        onChange={(e) => setLogoUrl(e.target.value)}
        placeholder="https://..."
        inputMode="url"
        className="cp-full"
      />

      <p className="hint">
        صور المكان ومنتجاته وعروضه بقت في شاشة <strong>صفحة المكان</strong>، عشان كل حاجة تبقى في مكان واحد.
      </p>

      <label className="field-label" htmlFor="directions">
        إزاي توصل (اختياري)
      </label>
      <input
        id="directions"
        value={directions}
        onChange={(e) => setDirections(e.target.value)}
        maxLength={500}
        placeholder="مثلا: فوق صيدلية النور، الدور الأول"
        className="cp-full"
      />

      <h3>مواعيد العمل</h3>
      <p className="hint">سجل ميعاد واحد أو اتنين في اليوم. اليوم اللي تسيبه فاضي هيظهر "مش مسجل" للمرضى.</p>
      <div className="cp-stack">
        {DAYS.map((day, d) => (
          <div key={day} className="cp-row cp-row-center">
            <strong className="cp-min62">{day}</strong>
            {dayHours[d].map((s, i) => (
              <span key={i} className="cp-row cp-row-tight">
                <input
                  aria-label={`${day} من ${i + 1}`}
                  type="time"
                  value={s.from}
                  onChange={(e) => setSlot(d, i, 'from', e.target.value)}
                />
                <input aria-label={`${day} إلى ${i + 1}`} type="time" value={s.to} onChange={(e) => setSlot(d, i, 'to', e.target.value)} />
              </span>
            ))}
            <button
              type="button"
              onClick={() =>
                setDayHours((cur) =>
                  cur.map((slots, idx) =>
                    idx === d
                      ? [
                          { from: '', to: '' },
                          { from: '', to: '' },
                        ]
                      : slots,
                  ),
                )
              }
            >
              مسح اليوم
            </button>
          </div>
        ))}
      </div>

      <h3>موقع المكان على الخريطة</h3>
      <p className="hint">افتح المكان على جوجل مابس، اضغط "مشاركة" وانسخ اللينك، والصقه هنا. هنقرأ الإحداثيات منه.</p>
      <div className="cp-row">
        <input
          aria-label="لينك المكان"
          value={mapLink}
          onChange={(e) => setMapLink(e.target.value)}
          placeholder="https://maps.app.goo.gl/..."
          className="cp-ltr-field"
        />
        <button type="button" onClick={useMapLink}>
          اقرأ الموقع
        </button>
      </div>
      <div className="cp-row cp-row-top">
        <label>
          خط العرض{' '}
          <input
            aria-label="خط العرض"
            value={lat}
            onChange={(e) => setLat(e.target.value)}
            inputMode="decimal"
            size={12}
            className="cp-ltr"
          />
        </label>
        <label>
          خط الطول{' '}
          <input
            aria-label="خط الطول"
            value={lng}
            onChange={(e) => setLng(e.target.value)}
            inputMode="decimal"
            size={12}
            className="cp-ltr"
          />
        </label>
        <button
          type="button"
          onClick={() => {
            setLat('');
            setLng('');
            setMapLink('');
            setMsg('اتمسح الموقع. اضغط حفظ عشان يتشال من صفحة العيادة.');
          }}
        >
          مسح الموقع
        </button>
      </div>
      {mapHref && (
        <p className="hint cp-right" dir="ltr">
          {lat}, {lng} ·{' '}
          <a href={mapHref} target="_blank" rel="noopener noreferrer">
            شوف المكان على الخريطة
          </a>
        </p>
      )}

      {msg && <p>{msg}</p>}
      {submission?.review && (
        <div className="review-box" data-submission-state={submission.pending ? 'PENDING' : (submission.lastDecision?.status ?? 'NONE')}>
          <p className="hint cp-flush">التعديلات هنا بتروح للإدارة الأول. صفحة {placeWord} بتفضل زي ما هي لحد ما توافق.</p>
          {submission.pending ? (
            <p role="status" className="cp-note">
              فيه طلب مستني المراجعة
              {new Date(submission.pending.createdAt).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo' })
                ? `، اتبعت في ${new Date(submission.pending.createdAt).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' })}`
                : ''}
              . لو عدّلت تاني وضغطت إرسال، الطلب بيتحدّث.
            </p>
          ) : submission.lastDecision ? (
            <p role="status" className="cp-note">
              {submission.lastDecision.status === 'APPROVED' ? 'آخر طلب اتوافق عليه واتنشر' : 'آخر طلب اترفض'}
              {submission.lastDecision.reason ? `: ${submission.lastDecision.reason}` : ''}
              {submission.lastDecision.changed ? ' (الإدارة عدّلت شوية حاجات قبل النشر)' : ''}.
            </p>
          ) : (
            <p className="hint cp-note">لسه مفيش طلبات مراجعة.</p>
          )}
          <label className="field-label" htmlFor="submission-note">
            كلمة للإدارة (اختياري)
          </label>
          <input
            id="submission-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={600}
            placeholder="مثلا: المواعيد اتغيرت من أول الشهر"
            className="cp-full"
          />
        </div>
      )}
      <button type="button" onClick={() => void save()} disabled={busy}>
        {busy
          ? submission?.review
            ? 'جاري الإرسال...'
            : 'جاري الحفظ...'
          : submission?.review
            ? `ابعت التعديل للمراجعة`
            : `حفظ بيانات ${placeWord}`}
      </button>
      <p className="hint">
        الصفحة اللي المرضى بيشوفوها:{' '}
        <a href={clinicPath(branchId)} target="_blank" rel="noopener noreferrer">
          افتح صفحة {placeWord}
        </a>{' '}
        (بتظهر للجمهور بعد ما الإدارة توثّق العيادة وتفعّل الفرع).
      </p>
    </div>
  );
}
