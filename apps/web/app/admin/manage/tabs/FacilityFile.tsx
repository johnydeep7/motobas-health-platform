'use client';

// «ملف المنشأة»: one facility's whole story on one screen.
//
// The list answers «who is this»; this answers «where did it come from, what happened to it, who did it and how much
// has it been used». It is read from one endpoint so the numbers and the history come from the same moment, and it
// holds no patient data at all: bookings are counted here and listed in «الحجوزات», nowhere else.

import { useCallback, useEffect, useState } from 'react';
import { api } from '../shared';
import { ORG_SOURCE, ORG_STATUS, ORG_TYPES } from '../labels';
import { auditActionAr, auditEntityAr, auditFieldAr } from '../audit-labels';

const fmt = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' });
const dayFmt = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'long', year: 'numeric' });
const when = (iso: string | null) => (iso ? fmt.format(new Date(iso)) : '—');
const day = (iso: string | null) => (iso ? dayFmt.format(new Date(iso)) : '—');

type By = { kind: string; name: string };
type StatusRow = { status: string; at: string; previous: string | null; by: By; reason: string | null };
type TimelineRow = {
  id: string;
  at: string;
  action: string;
  entityType: string;
  reason: string | null;
  by: By;
  details: Record<string, unknown>;
};

export type FacilityFileData = {
  organization: {
    id: string;
    name: string;
    type: string;
    plan: string;
    /** The package the clinic sees on its own screen («مشترك ميعاد»), which the internal level only stands for. */
    planStageKey?: string | null;
    specialtyAr: string | null;
    verificationStatus: string;
    verifiedAt: string | null;
    lastReviewedAt: string | null;
    createdAt: string;
    updatedAt: string;
    bookingAcceptance: string | null;
    cancelCutoffHours: number | null;
    isFeatured: boolean;
  };
  source: {
    kind: string;
    at: string;
    claim: { id: string; status: string; at: string; decidedAt: string | null; place: string | null; contactName: string } | null;
  };
  status: { current: string; since: string; history: StatusRow[] };
  counts: {
    bookings: number;
    lastBookingAt: string | null;
    lastActivityAt: string | null;
    branches: number;
    activeBranches: number;
    services: number;
    activeServices: number;
    members: number;
  };
  lastEdit: { at: string; action: string; entityType: string; by: By } | null;
  branches: { id: string; name: string; village: string; isActive: boolean; services: number }[];
  listings: { id: string; nameAr: string; isPublished: boolean; verificationStatus: string }[];
  timeline: TimelineRow[];
};

/** What a detail value means when it is printed beside a timeline row. */
/** Every number on this screen in the digits the rest of the panel uses. */
const arNum = (value: number) => value.toLocaleString('ar-EG');

/**
 * One value as he reads it: a nested change is named by the same map as the row around it, numbers are in Arabic
 * digits, a date is a date rather than the ISO string the log stores, and an empty value says so.
 */
function detailText(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'مش محدد';
  if (typeof value === 'boolean') return value ? 'نعم' : 'لا';
  if (typeof value === 'number') return arNum(value);
  if (Array.isArray(value)) return value.map(detailText).join('، ');
  if (value && typeof value === 'object') {
    const row = value as Record<string, unknown>;
    return Object.entries(row)
      .map(([k, v]) => `${auditFieldAr(k)}: ${detailText(v)}`)
      .join(' · ');
  }
  const text = String(value);
  return /^\d{4}-\d{2}-\d{2}T/.test(text) ? when(text) : text;
}

/** A status inside a timeline row is a code the panel already has Arabic for; anything else prints as it is. */
/**
 * A value inside a timeline row, in words. Statuses and plans are codes the panel already has names for — the plan
 * names are the owner's own, read from his settings, so a level he renamed reads the way he named it and an unknown
 * code still shows as itself rather than disappearing.
 */
function statusWord(key: string, value: unknown, planWord: (code: string) => string): string {
  const code = typeof value === 'string' ? value : '';
  if ((key === 'previousStatus' || key === 'status') && code) return ORG_STATUS[code] ?? code;
  if ((key === 'from' || key === 'to' || key === 'plan') && code) return planWord(code);
  return detailText(value);
}

const CLAIM_STATUS_AR: Record<string, string> = { PENDING: 'تحت المراجعة', APPROVED: 'مقبولة', REJECTED: 'مرفوضة' };

export function FacilityFile({ orgId, onBack }: { orgId: string; onBack: () => void }) {
  const [file, setFile] = useState<FacilityFileData | null>(null);
  const [err, setErr] = useState('');
  const [planNames, setPlanNames] = useState<Record<string, string>>({});
  const [stages, setStages] = useState<{ key: string; nameAr: string; plan: string | null; priceText?: string }[]>([]);
  const load = useCallback(async () => {
    const r = await api(`/manage/organizations/${orgId}/file`);
    if (!r.ok) {
      setErr('مش قادر أجيب ملف المنشأة دلوقتي. جرّب تاني.');
      return;
    }
    setErr('');
    setFile(r.data as FacilityFileData);
  }, [orgId]);
  useEffect(() => {
    void load();
  }, [load]);
  // A plan code has two names: the internal level («المستوى الأول») and the package the clinic sees («مشترك ميعاد»).
  // The clinic's own screen shows the package, so this screen says the same word for the same thing; the level is only
  // the fallback for a code no stage carries.
  useEffect(() => {
    void (async () => {
      const [levels, stageRows] = await Promise.all([api('/manage/plan-settings'), api('/manage/plan-stages')]);
      if (levels.ok) {
        const rows = (levels.data as { levels?: { plan: string; nameAr?: string }[] }).levels ?? [];
        setPlanNames(Object.fromEntries(rows.filter((l) => l.nameAr).map((l) => [l.plan, l.nameAr as string])));
      }
      if (stageRows.ok) {
        const rows = (stageRows.data as { stages?: { key: string; nameAr: string; plan: string | null; priceText?: string }[] })
          .stages ?? [];
        setStages(rows);
      }
    })();
  }, []);

  if (err)
    return (
      <div className="manage-panel">
        <button type="button" onClick={onBack}>
          رجوع للمنشآت
        </button>
        <p className="hint">{err}</p>
      </div>
    );
  if (!file)
    return (
      <div className="manage-panel">
        <p className="hint">بجيب ملف المنشأة…</p>
      </div>
    );

  const o = file.organization;
  /** The package a level code stands for, in the words the clinic reads on its own screen. */
  const planWord = (code: string) => stages.find((s) => s.plan === code)?.nameAr ?? planNames[code] ?? code;
  // The package and its price come from the same stage row, so the file cannot name a package without the number the
  // signup page sells it at. A stage with no price in words simply stops at its name.
  const currentStageRow = stages.find((s) => s.key === o.planStageKey) ?? stages.find((s) => s.plan === o.plan);
  const currentStage = currentStageRow
    ? [currentStageRow.nameAr, currentStageRow.priceText].filter(Boolean).join(' · ')
    : planWord(o.plan);
  const sourceLine =
    file.source.kind === 'CLAIM'
      ? `استلمت صفحتها بطلب استلام${file.source.claim?.place ? ` («${file.source.claim.place}»)` : ''}`
      : (ORG_SOURCE[file.source.kind] ?? file.source.kind);

  return (
    <div className="facility-file">
      <div className="result-meta" style={{ marginBottom: 8 }}>
        <button type="button" onClick={onBack}>
          رجوع للمنشآت
        </button>
        <button type="button" onClick={() => void load()}>
          تحديث الملف
        </button>
      </div>

      <h2>
        {o.name}{' '}
        <span className="result-type">
          {ORG_TYPES[o.type] ?? o.type}
          {o.specialtyAr ? ` · ${o.specialtyAr}` : ''} · {ORG_STATUS[o.verificationStatus] ?? o.verificationStatus}
        </span>
      </h2>

      <div className="manage-panel">
        <h3>البيانات الأساسية</h3>
        <dl className="facility-facts">
          <div>
            <dt>تاريخ الإضافة</dt>
            <dd>{day(o.createdAt)}</dd>
          </div>
          <div>
            <dt>المصدر</dt>
            <dd>
              {sourceLine}
              <span className="hint"> · {when(file.source.at)}</span>
            </dd>
          </div>
          <div>
            <dt>الحالة الحالية</dt>
            <dd>
              {ORG_STATUS[file.status.current] ?? file.status.current}
              <span className="hint"> · من {when(file.status.since)}</span>
            </dd>
          </div>
          <div>
            <dt>الباقة الحالية</dt>
            <dd>{currentStage}</dd>
          </div>
          <div>
            <dt>عدد الحجوزات</dt>
            <dd>{arNum(file.counts.bookings)}</dd>
          </div>
          <div>
            <dt>آخر حجز</dt>
            <dd>{when(file.counts.lastBookingAt)}</dd>
          </div>
          <div>
            <dt>آخر نشاط</dt>
            <dd>{when(file.counts.lastActivityAt)}</dd>
          </div>
          <div>
            <dt>آخر تعديل</dt>
            <dd>
              {file.lastEdit ? (
                <>
                  {auditActionAr(file.lastEdit.action)}
                  <span className="hint">
                    {' '}
                    · {file.lastEdit.by.name} · {when(file.lastEdit.at)}
                  </span>
                </>
              ) : (
                'مفيش تعديلات مسجلة'
              )}
            </dd>
          </div>
          <div>
            <dt>الفروع والخدمات</dt>
            <dd>
              {arNum(file.counts.branches)} فرع ({arNum(file.counts.activeBranches)} مفعّل) · {arNum(file.counts.services)} خدمة (
              {arNum(file.counts.activeServices)} مفعّلة) · {arNum(file.counts.members)} عضو
            </dd>
          </div>
          <div>
            <dt>الظهور في الدليل</dt>
            <dd>
              {file.listings.length === 0
                ? 'مش مربوطة بمكان في الدليل'
                : file.listings.map((l) => `${l.nameAr} (${l.isPublished ? 'ظاهر' : 'مخفي'})`).join(' · ')}
            </dd>
          </div>
        </dl>
      </div>

      <div className="manage-panel">
        <h3>تاريخ الحالة</h3>
        {file.status.history.length === 0 ? (
          <p className="hint">مفيش تغييرات حالة مسجلة.</p>
        ) : (
          <ul className="facility-history">
            {file.status.history.map((row, i) => (
              <li key={`${row.at}-${i}`}>
                <strong>{ORG_STATUS[row.status] ?? row.status}</strong>
                {row.previous ? <span className="hint"> (قبلها: {ORG_STATUS[row.previous] ?? row.previous})</span> : null} · {when(row.at)}{' '}
                · {row.by.name}
                {row.reason ? <span className="hint"> · السبب: {row.reason}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="manage-panel">
        <h3>التايم لاين ({arNum(file.timeline.length)})</h3>
        {file.timeline.length === 0 ? (
          <p className="hint">مفيش سطور في سجل المراجعة للمنشأة دي لحد الآن.</p>
        ) : (
          <ol className="facility-timeline">
            {file.timeline.map((row) => (
              <li key={row.id}>
                <div>
                  <strong>{auditActionAr(row.action)}</strong>
                  <span className="hint">
                    {' '}
                    · {auditEntityAr(row.entityType)} · {when(row.at)} · {row.by.name}
                  </span>
                </div>
                {row.reason ? <div className="hint">السبب: {row.reason}</div> : null}
                {Object.keys(row.details).length > 0 ? (
                  <div className="hint">
                    {Object.entries(row.details)
                      .map(([k, v]) => `${auditFieldAr(k)}: ${statusWord(k, v, planWord)}`)
                      .join(' · ')}
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

/** The claim's own state, printed on the list row when a facility came from a claim. */
export const claimStatusAr = (status: string | null) => (status ? (CLAIM_STATUS_AR[status] ?? status) : '');
