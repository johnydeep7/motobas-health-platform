'use client';

import { useCallback, useEffect, useState } from 'react';

/**
 * «المراحل والميزات»: the four packages, the one list of features, and which package opens which feature.
 *
 * One screen, because these are one decision. He renames a stage, prices it, decides whether the signup page shows it,
 * and moves any feature between the stages — and the screen answers with each stage's own list and how many features
 * are in it. A feature is switched on and off from the same row, because a feature that is in a package and a feature
 * that is live are two states of the same thing and reading them apart is how a card ends up promising something the
 * site does not do.
 *
 * No percentage is drawn anywhere: a stage is its features, listed and counted.
 */
type Stage = {
  key: string;
  nameAr: string;
  position: number;
  monthlyPriceEgp: number | null;
  isTrial: boolean;
  isVisible: boolean;
  priceText: string;
  featureCount: number;
  enabledCount: number;
};
type Feature = {
  key: string;
  nameAr: string;
  lineAr: string;
  stageKey: string | null;
  position: number;
  isEnabled: boolean;
  knownToCode: boolean;
};
type Data = {
  trialDays: number;
  stages: Stage[];
  features: Feature[];
  limits?: { stageNameMax?: number; stagePriceMaxEgp?: number; reasonMax?: number };
};
type Call = (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status: number; data: unknown }>;

const errOf = (data: unknown): string => {
  const body = data as { message?: unknown } | null;
  const message = body?.message;
  if (Array.isArray(message)) return String(message[0] ?? 'الحفظ فشل.');
  return typeof message === 'string' && message ? message : 'الحفظ فشل. جرّب تاني.';
};

/** One stage's editable words, kept in the panel's own state so a save sends only what he typed. */
type Draft = { nameAr: string; price: string; isVisible: boolean; isTrial: boolean };

export default function PlanStagesPanel({ call }: { call: Call }) {
  const [data, setData] = useState<Data | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [trial, setTrial] = useState('');
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await call('/manage/plan-stages');
    if (!r.ok) {
      setMsg('مقدرتش أقرأ المراحل. جرّب تحديث الصفحة.');
      return;
    }
    const next = r.data as Data;
    setData(next);
    setTrial(String(next.trialDays));
    setDrafts(
      Object.fromEntries(
        next.stages.map((stage) => [
          stage.key,
          {
            nameAr: stage.nameAr,
            price: typeof stage.monthlyPriceEgp === 'number' ? String(stage.monthlyPriceEgp) : '',
            isVisible: stage.isVisible,
            isTrial: stage.isTrial,
          },
        ]),
      ),
    );
  }, [call]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(body: unknown, done: string) {
    setBusy(true);
    setMsg('');
    const r = await call('/manage/plan-stages', 'PATCH', body);
    setBusy(false);
    if (!r.ok) {
      setMsg(errOf(r.data));
      return;
    }
    setReason('');
    await load();
    setMsg(done);
  }

  async function saveStage(stage: Stage) {
    const draft = drafts[stage.key];
    if (!draft) return;
    const price = draft.price.trim();
    const body = {
      stages: [
        {
          key: stage.key,
          nameAr: draft.nameAr,
          monthlyPriceEgp: price === '' ? null : Number(price),
          isVisible: draft.isVisible,
          isTrial: draft.isTrial,
        },
      ],
      ...(reason.trim() ? { reason: reason.trim() } : {}),
    };
    await save(body, `اتحفظت ${draft.nameAr || stage.nameAr}.`);
  }

  async function moveFeature(feature: Feature, stageKey: string) {
    await save(
      { features: [{ key: feature.key, stageKey: stageKey === '' ? null : stageKey }] },
      `اتنقلت «${feature.nameAr}»${stageKey === '' ? ' برّه المراحل' : ''}.`,
    );
  }

  async function toggleFeature(feature: Feature) {
    await save(
      { switches: [{ key: feature.key, isEnabled: !feature.isEnabled }], ...(reason.trim() ? { reason: reason.trim() } : {}) },
      `${feature.isEnabled ? 'اتقفلت' : 'اتفتحت'} «${feature.nameAr}».`,
    );
  }

  async function saveTrial() {
    const days = trial.trim() === '' ? null : Number(trial);
    await save({ trialDays: days, ...(reason.trim() ? { reason: reason.trim() } : {}) }, 'اتحفظت مدة التجربة.');
  }

  if (!data) return <p className="manage-message">{msg || 'جاري تحميل المراحل...'}</p>;

  const unplaced = data.features.filter((feature) => feature.stageKey === null);
  const stageName = (key: string | null) => data.stages.find((stage) => stage.key === key)?.nameAr ?? '—';

  return (
    <div className="manage-panel" data-plan-stages>
      <h2 className="panel-title">المراحل والميزات</h2>
      <p className="note">
        المراحل أربعة، وكل ميزة في المنصة بتتفتح في مرحلة واحدة. اللي بتشوفه هنا هو اللي بيظهر على الكارت وصفحة تسجيل العيادة، ومن غير أي
        رقم مئوي.
      </p>

      <div className="form-group" data-plan-trial>
        <label>
          مدة التجربة (بالأيام) للمرحلة اللي عليها علامة التجربة
          <input inputMode="numeric" value={trial} onChange={(e) => setTrial(e.target.value)} dir="ltr" />
        </label>
        <button type="button" onClick={saveTrial} disabled={busy}>
          حفظ المدة
        </button>
      </div>

      <label className="form-group">
        السبب (مطلوب لما تغيّر سعر مرحلة، بيتسجل في سجل المراجعة)
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
      </label>

      {data.stages.map((stage) => {
        const draft = drafts[stage.key];
        const own = data.features.filter((feature) => feature.stageKey === stage.key);
        return (
          <section className="result-card" key={stage.key} data-plan-stage={stage.key}>
            <h3>
              {stage.position}. {stage.nameAr}{' '}
              <span className="note">
                ({stage.featureCount} ميزة، {stage.enabledCount} مفتوحة)
              </span>
            </h3>
            {draft && (
              <div className="form-group">
                <label>
                  الاسم العربي
                  <input
                    value={draft.nameAr}
                    onChange={(e) => setDrafts((c) => ({ ...c, [stage.key]: { ...draft, nameAr: e.target.value } }))}
                  />
                </label>
                <label>
                  السعر الشهري بالجنيه (سيبه فاضي = «غير محدد»)
                  <input
                    inputMode="numeric"
                    dir="ltr"
                    value={draft.price}
                    onChange={(e) => setDrafts((c) => ({ ...c, [stage.key]: { ...draft, price: e.target.value } }))}
                  />
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={draft.isVisible}
                    onChange={(e) => setDrafts((c) => ({ ...c, [stage.key]: { ...draft, isVisible: e.target.checked } }))}
                  />
                  تظهر في صفحة تسجيل العيادة
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={draft.isTrial}
                    onChange={(e) => setDrafts((c) => ({ ...c, [stage.key]: { ...draft, isTrial: e.target.checked } }))}
                  />
                  مرحلة التجربة المجانية
                </label>
                <p className="note">
                  السعر زي ما هيظهر على الكارت: {draft.price.trim() === '' ? 'غير محدد' : `${draft.price} جنيه في الشهر`}
                </p>
                <button type="button" onClick={() => saveStage(stage)} disabled={busy}>
                  حفظ المرحلة
                </button>
              </div>
            )}

            <h4>ميزات المرحلة</h4>
            {own.length === 0 ? (
              <p className="note">مفيش ميزات في المرحلة دي. انقل ميزة من مرحلة تانية أو من اللي برّه المراحل.</p>
            ) : (
              <ul className="plan-feature-list">
                {own.map((feature) => (
                  <li key={feature.key} data-plan-feature={feature.key}>
                    <div>
                      <strong>{feature.nameAr}</strong>
                      <p className="note">{feature.lineAr}</p>
                    </div>
                    <div className="plan-feature-actions">
                      <span
                        className={`badge ${feature.isEnabled ? 'badge-ok' : 'badge-off'}`}
                        data-feature-state={feature.isEnabled ? 'on' : 'off'}
                      >
                        {feature.isEnabled ? 'مفتوحة' : 'مقفولة'}
                      </span>
                      {feature.knownToCode ? (
                        <button type="button" onClick={() => toggleFeature(feature)} disabled={busy}>
                          {feature.isEnabled ? 'اقفلها' : 'افتحها'}
                        </button>
                      ) : (
                        <span className="note">مش مفتاح في الكود</span>
                      )}
                      <select value={feature.stageKey ?? ''} onChange={(e) => moveFeature(feature, e.target.value)} disabled={busy}>
                        {data.stages.map((option) => (
                          <option key={option.key} value={option.key}>
                            {option.nameAr}
                          </option>
                        ))}
                        <option value="">برّه المراحل</option>
                      </select>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}

      <section className="result-card" data-plan-unplaced>
        <h3>ميزات برّه المراحل ({unplaced.length})</h3>
        {unplaced.length === 0 ? (
          <p className="note">كل ميزة في المنصة متوزعة على مرحلة.</p>
        ) : (
          <ul className="plan-feature-list">
            {unplaced.map((feature) => (
              <li key={feature.key} data-plan-feature={feature.key}>
                <div>
                  <strong>{feature.nameAr}</strong>
                  <p className="note">{feature.lineAr}</p>
                </div>
                <div className="plan-feature-actions">
                  <span className="note">{stageName(feature.stageKey)}</span>
                  <select value="" onChange={(e) => moveFeature(feature, e.target.value)} disabled={busy}>
                    <option value="">انقلها إلى…</option>
                    {data.stages.map((option) => (
                      <option key={option.key} value={option.key}>
                        {option.nameAr}
                      </option>
                    ))}
                  </select>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {msg && (
        <p className="manage-message" role="status">
          {msg}
        </p>
      )}
    </div>
  );
}
