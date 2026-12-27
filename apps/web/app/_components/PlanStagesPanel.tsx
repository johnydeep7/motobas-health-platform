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
  yearlyPriceEgp: number | null;
  isTrial: boolean;
  isVisible: boolean;
  /** The clinic level this stage carries. A stage with none opens nothing new — the legacy «دعم ميعاد» is one. */
  plan?: string | null;
  priceText: string;
  yearlyPriceText: string | null;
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
/** One place and the stage it sits on: what the owner moves between packages from this screen. */
type Clinic = { id: string; name: string; plan: string; stageKey: string | null };
type Data = {
  trialDays: number;
  /** The one switch that decides whether a price may appear on the site. */
  showPricesOnSite?: boolean;
  /** The one-time fee and the pilot count, written from this tab beside the prices. Null is «غير محدد». */
  setupFeeEgp?: number | null;
  setupFeeText?: string;
  freePilotClinics?: number | null;
  freePilotText?: string | null;
  /** «حدود الباقة المجانية»: what a clinic on the free stage may have, and the shipped default behind each. */
  freeBranchCap?: number;
  freeBranchCapDefault?: number;
  freeStaffCap?: number;
  freeStaffCapDefault?: number;
  /** «الإيراد المتوقع»: the clinics on each stage times that stage's price. */
  revenue?: {
    perStage: {
      key: string;
      nameAr: string;
      clinics: number;
      monthlyPriceEgp: number | null;
      yearlyPriceEgp: number | null;
      isVisible: boolean;
    }[];
    expectedMonthlyEgp: number;
    expectedMonthlyFromYearlyEgp?: number;
    expectedYearlyEgp?: number;
    missingPrice: string[];
    unassignedClinics: number;
  };
  stages: Stage[];
  features: Feature[];
  clinics?: Clinic[];
  limits?: {
    stageNameMax?: number;
    stagePriceMaxEgp?: number;
    reasonMax?: number;
    setupFeeMaxEgp?: number;
    freePilotClinicsMax?: number;
    freeBranchCapMax?: number;
    freeStaffCapMax?: number;
  };
};
type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: unknown }>;

const errOf = (data: unknown): string => {
  const body = data as { message?: unknown } | null;
  const message = body?.message;
  if (Array.isArray(message)) return String(message[0] ?? 'الحفظ فشل.');
  return typeof message === 'string' && message ? message : 'الحفظ فشل. جرّب تاني.';
};

/** One stage's editable words, kept in the panel's own state so a save sends only what he typed. */
type Draft = {
  nameAr: string;
  price: string;
  yearlyPrice: string;
  isVisible: boolean;
  isTrial: boolean;
  position: string;
};

export default function PlanStagesPanel({ call }: { call: Call }) {
  const [data, setData] = useState<Data | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [trial, setTrial] = useState('');
  const [setupFee, setSetupFee] = useState('');
  const [pilotClinics, setPilotClinics] = useState('');
  const [branchCap, setBranchCap] = useState('');
  const [staffCap, setStaffCap] = useState('');
  const [showPrices, setShowPrices] = useState(false);
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const r = await call('/manage/plan-stages', 'GET', undefined, signal);
      if (signal?.aborted) return;
      if (!r.ok) {
        setMsg('مقدرتش أقرأ المراحل. جرّب تحديث الصفحة.');
        return;
      }
      const next = r.data as Data;
      setData(next);
      setTrial(String(next.trialDays));
      setShowPrices(Boolean(next.showPricesOnSite));
      setSetupFee(typeof next.setupFeeEgp === 'number' ? String(next.setupFeeEgp) : '');
      setPilotClinics(typeof next.freePilotClinics === 'number' ? String(next.freePilotClinics) : '');
      setBranchCap(typeof next.freeBranchCap === 'number' ? String(next.freeBranchCap) : '');
      setStaffCap(typeof next.freeStaffCap === 'number' ? String(next.freeStaffCap) : '');
      setDrafts(
        Object.fromEntries(
          next.stages.map((stage) => [
            stage.key,
            {
              nameAr: stage.nameAr,
              price: typeof stage.monthlyPriceEgp === 'number' ? String(stage.monthlyPriceEgp) : '',
              yearlyPrice: typeof stage.yearlyPriceEgp === 'number' ? String(stage.yearlyPriceEgp) : '',
              isVisible: stage.isVisible,
              isTrial: stage.isTrial,
              position: String(stage.position),
            },
          ]),
        ),
      );
    },
    [call],
  );

  // The panel is dropped as the desk moves between sections: its read goes with it.
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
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
    const yearly = draft.yearlyPrice.trim();
    const body = {
      stages: [
        {
          key: stage.key,
          nameAr: draft.nameAr,
          monthlyPriceEgp: price === '' ? null : Number(price),
          yearlyPriceEgp: yearly === '' ? null : Number(yearly),
          isVisible: draft.isVisible,
          isTrial: draft.isTrial,
          position: draft.position.trim() === '' ? undefined : Number(draft.position),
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

  /**
   * One step up or down inside the stage's own list. The two neighbours swap positions, which is what the card's order
   * is: the first four features of a stage are the four lines on its card, so this is the control that decides what a
   * clinic actually reads.
   */
  async function moveFeatureOrder(feature: Feature, step: -1 | 1) {
    const own = data?.features.filter((row) => row.stageKey === feature.stageKey).sort((a, b) => a.position - b.position) ?? [];
    const index = own.findIndex((row) => row.key === feature.key);
    const neighbour = own[index + step];
    if (!neighbour) return;
    await save(
      {
        features: [
          { key: feature.key, position: neighbour.position },
          { key: neighbour.key, position: feature.position },
        ],
      },
      `اتغيّر ترتيب «${feature.nameAr}» في القائمة.`,
    );
  }

  /** One place onto another package. The stage carries its level, so its reports follow the move. */
  async function assignClinic(clinic: Clinic, stageKey: string) {
    await save({ assignments: [{ organizationId: clinic.id, stageKey }] }, `اتنقلت «${clinic.name}» لـ${stageName(stageKey)}.`);
    // The list is regrouped here as well, because the read that follows the save can come back a moment before the move
    // is visible to it. A dropdown still showing the package the clinic just left reads like the move never happened.
    setData((prev) =>
      prev ? { ...prev, clinics: (prev.clinics ?? []).map((row) => (row.id === clinic.id ? { ...row, stageKey } : row)) } : prev,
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

  /**
   * The one-time fee and the pilot count: one save each, so a number he is still typing does not travel with the other.
   * An empty field clears the value back to «غير محدد», which is what an empty box means everywhere on this panel.
   */
  async function saveSetupFee() {
    const value = setupFee.trim() === '' ? null : Number(setupFee);
    await save({ setupFeeEgp: value, ...(reason.trim() ? { reason: reason.trim() } : {}) }, 'اتحفظت رسوم التأسيس.');
  }

  async function savePilotClinics() {
    const value = pilotClinics.trim() === '' ? null : Number(pilotClinics);
    await save({ freePilotClinics: value, ...(reason.trim() ? { reason: reason.trim() } : {}) }, 'اتحفظ عدد العيادات المجانية.');
  }

  /**
   * «حدود الباقة المجانية»: one save each, like the pilot count, so a number he is still typing does not travel with the
   * other. Empty means the shipped default, which the note under the field spells out.
   */
  async function saveBranchCap() {
    const value = branchCap.trim() === '' ? null : Number(branchCap);
    await save({ freeBranchCap: value, ...(reason.trim() ? { reason: reason.trim() } : {}) }, 'اتحفظ حد الفروع.');
  }

  async function saveStaffCap() {
    const value = staffCap.trim() === '' ? null : Number(staffCap);
    await save({ freeStaffCap: value, ...(reason.trim() ? { reason: reason.trim() } : {}) }, 'اتحفظ حد حسابات الفريق.');
  }

  /** The one price switch. It lives here because this tab owns the prices: off, no price reaches the site at all. */
  async function savePricesSwitch(next: boolean) {
    await save(
      { showPricesOnSite: next, ...(reason.trim() ? { reason: reason.trim() } : {}) },
      next ? 'الأسعار بقت تظهر على الموقع.' : 'الأسعار اتخفت من الموقع.',
    );
  }

  if (!data) return <p className="manage-message">{msg || 'جاري تحميل المراحل...'}</p>;

  const unplaced = data.features.filter((feature) => feature.stageKey === null);
  const stageName = (key: string | null) => data.stages.find((stage) => stage.key === key)?.nameAr ?? '—';
  // Every place on one stage, in the list the server sent (already sorted by name).
  const clinicsOf = (key: string) => (data.clinics ?? []).filter((clinic) => clinic.stageKey === key);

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

      <div className="form-group" data-plan-setup-fee>
        <label>
          رسوم التأسيس، مرة واحدة عند الاشتراك (جنيه) — سيبه فاضي = «غير محدد»، واكتب ٠ = «بدون رسوم تأسيس»
          <input inputMode="numeric" dir="ltr" value={setupFee} placeholder="غير محدد" onChange={(e) => setSetupFee(e.target.value)} />
        </label>
        <button type="button" onClick={saveSetupFee} disabled={busy}>
          حفظ رسوم التأسيس
        </button>
        <p className="note">
          الزيارة على الموقع: {typeof data.setupFeeEgp === 'number' ? data.setupFeeText : 'غير محدد'} — والرقم ده مش بيظهر على الموقع غير
          لما مفتاح «إظهار الأسعار على الموقع» يكون مفتوح.
        </p>
      </div>

      <div className="form-group" data-plan-pilot>
        <label>
          أول كام عيادة على أعلى باقة مجانًا (عدد) — سيبه فاضي = مفيش وعد بعدد
          <input
            inputMode="numeric"
            dir="ltr"
            value={pilotClinics}
            placeholder="غير محدد"
            onChange={(e) => setPilotClinics(e.target.value)}
          />
        </label>
        <button type="button" onClick={savePilotClinics} disabled={busy}>
          حفظ عدد العيادات المجانية
        </button>
        <p className="note">
          {data.freePilotText ?? 'غير محدد'} — ده وعد بيتقال على صفحة التسجيل لما الأسعار تكون ظاهرة، فخليه رقم أنت قادر توفيه.
        </p>
      </div>

      <div className="form-group" data-plan-branch-cap>
        <label>
          الباقة المجانية: عدد الفروع — سيبه فاضي = {data.freeBranchCapDefault ?? 1}
          <input
            inputMode="numeric"
            dir="ltr"
            value={branchCap}
            placeholder={String(data.freeBranchCapDefault ?? 1)}
            onChange={(e) => setBranchCap(e.target.value)}
          />
        </label>
        <button type="button" onClick={saveBranchCap} disabled={busy}>
          حفظ حد الفروع
        </button>
        <p className="note">
          عيادة على «بداية ميعاد» تفتح {data.freeBranchCap ?? data.freeBranchCapDefault ?? 1} فرع. اللي فوق الحد مش بيتقفل ومش بيتشال منه
          حاجة — بس مش يقدر يفتح فرع جديد لحد ما ينزل تحت الحد أو يرفع الباقة.
        </p>
      </div>

      <div className="form-group" data-plan-staff-cap>
        <label>
          الباقة المجانية: عدد حسابات الفريق (صاحب العيادة واحد منهم) — سيبه فاضي = {data.freeStaffCapDefault ?? 3}
          <input
            inputMode="numeric"
            dir="ltr"
            value={staffCap}
            placeholder={String(data.freeStaffCapDefault ?? 3)}
            onChange={(e) => setStaffCap(e.target.value)}
          />
        </label>
        <button type="button" onClick={saveStaffCap} disabled={busy}>
          حفظ حد حسابات الفريق
        </button>
        <p className="note">
          نفس القاعدة: الحسابات اللي موجودة بتفضل، والحد بيمنع حساب جديد بس. لو عيادة عندها أكتر من الحد، هتفضل شغالة زي ما هي وبتقدر توقف
          حساب وتضيف مكانه.
        </p>
      </div>

      {/* The reason is its own group with a label inside it, like every other field: a label that is itself the bordered
          group lays its text and its input on one line, and the text runs out of the box. */}
      <div className="form-group">
        <label>
          السبب (مطلوب لما تغيّر سعر مرحلة، بيتسجل في سجل المراجعة)
          <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
        </label>
      </div>

      <div className="form-group" data-plan-price-switch>
        <label className="check">
          <input
            type="checkbox"
            checked={showPrices}
            onChange={(e) => void savePricesSwitch(e.target.checked)}
            disabled={busy}
            aria-label="إظهار الأسعار على الموقع"
          />
          إظهار الأسعار على الموقع
        </label>
        <p className="note">
          مقفول افتراضيًا: وهو مقفول، مفيش سعر بيوصل صفحة تسجيل العيادة ولا الـ API — لا شهري ولا سنوي ولا رسوم تأسيس. مش مخفي بس، بيتبعت
          فاضي. أول ما تشغله، سعر كل مرحلة والرسوم يظهروا زي ما هما مكتوبين هنا.
        </p>
      </div>

      {data.revenue && (
        <p className="note" data-plan-revenue>
          الإيراد المتوقع شهريًا من المراحل: {data.revenue.expectedMonthlyEgp} جنيه، على عدد العيادات اللي على كل مرحلة دلوقتي وأسعار المراحل
          اللي ليها سعر. {data.revenue.perStage.map((row) => `${row.nameAr}: ${row.clinics}`).join(' — ')}
          {data.revenue.missingPrice.length > 0 &&
            ` — ناقص: ${data.revenue.missingPrice
              .map((key) => data.stages.find((stage) => stage.key === key)?.nameAr ?? key)
              .join(' و')} عليها عيادات وسعرها غير محدد.`}
          {data.revenue.unassignedClinics > 0 &&
            ` — عيادات على مستوى مش مربوط بمرحلة (مش داخلة في الحساب): ${data.revenue.unassignedClinics}.`}
          {typeof data.revenue.expectedYearlyEgp === 'number' &&
            ` — ولو نفس العيادات دفعت سنوي: ${data.revenue.expectedYearlyEgp} جنيه في السنة (${data.revenue.expectedMonthlyFromYearlyEgp ?? 0} في الشهر).`}
        </p>
      )}

      {data.stages.map((stage) => {
        const draft = drafts[stage.key];
        const own = data.features.filter((feature) => feature.stageKey === stage.key);
        return (
          <section className="result-card" key={stage.key} data-plan-stage={stage.key}>
            <h3>
              {stage.position}. {stage.nameAr}{' '}
              <span className="note">
                ({stage.featureCount} ميزة، {stage.enabledCount} مفتوحة، {clinicsOf(stage.key).length} عيادة)
              </span>{' '}
              {/* A stage that carries no level opens nothing a clinic pays for, and its price was never decided. It stays
                  in the list so nobody loses it, and it is labelled here so nobody reuses it as a live package. */}
              {!stage.isTrial && !stage.plan && (
                <span className="badge badge-off" data-stage-legacy={stage.key}>
                  مرحلة قديمة — مش مربوطة بمستوى
                </span>
              )}
            </h3>
            {!stage.isTrial && !stage.plan && (
              <p className="note">
                المرحلة دي مش مربوطة بمستوى عيادة، ومش بتفتح أي ميزة على حسابها، ومخفية عن الموقع. سايبينها زي ما هي عشان مفيش رقم اتحسم
                فيها؛ لو عايز تستخدمها كباقة حقيقية، اربطها بمستوى الأول.
              </p>
            )}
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
                  الترتيب (١ = أول مرحلة، وكل رقم بيحدد مكانها على صفحة التسجيل)
                  <input
                    inputMode="numeric"
                    dir="ltr"
                    value={draft.position}
                    onChange={(e) => setDrafts((c) => ({ ...c, [stage.key]: { ...draft, position: e.target.value } }))}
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
                <label>
                  السعر السنوي بالجنيه (سيبه فاضي = «غير محدد»، والكارت يقول الشهري بس)
                  <input
                    inputMode="numeric"
                    dir="ltr"
                    value={draft.yearlyPrice}
                    onChange={(e) => setDrafts((c) => ({ ...c, [stage.key]: { ...draft, yearlyPrice: e.target.value } }))}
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
                  {draft.yearlyPrice.trim() === '' ? ' — ومفيش سعر سنوي' : ` — أو ${draft.yearlyPrice} جنيه في السنة`}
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
                      <button
                        type="button"
                        aria-label={`قدّم «${feature.nameAr}» في القائمة`}
                        onClick={() => moveFeatureOrder(feature, -1)}
                        disabled={busy || own.indexOf(feature) === 0}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        aria-label={`أخّر «${feature.nameAr}» في القائمة`}
                        onClick={() => moveFeatureOrder(feature, 1)}
                        disabled={busy || own.indexOf(feature) === own.length - 1}
                      >
                        ↓
                      </button>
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

            <h4>العيادات على الباقة دي ({clinicsOf(stage.key).length})</h4>
            {clinicsOf(stage.key).length === 0 ? (
              <p className="note">مفيش عيادة على الباقة دي. انقل عيادة من باقة تانية من هنا.</p>
            ) : (
              <ul className="plan-feature-list">
                {clinicsOf(stage.key).map((clinic) => (
                  <li key={clinic.id} data-plan-clinic={clinic.id}>
                    <div>
                      <strong>{clinic.name}</strong>
                    </div>
                    <div className="plan-feature-actions">
                      <select value={stage.key} onChange={(e) => assignClinic(clinic, e.target.value)} disabled={busy}>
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
