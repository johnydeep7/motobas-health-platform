'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { apiBase } from '../_lib/api-base';
import SiteHeader from '../_components/SiteHeader';
import PlanCard from '../_components/PlanCard';
import LoginHero from '../_components/LoginHero';
import { EyeMark } from '../_components/field-icons';
import { arabicDigits } from '../_lib/digits';

type Village = { id: string; nameAr: string; districtNameAr?: string };
/**
 * One stage as the panel publishes it: its name, its price in words while prices are allowed on the site, and the
 * features that are really in it. Only the stages he left visible arrive here, so a stage whose content is not ready
 * never shows on this page.
 */
type PlanStage = {
  key: string;
  nameAr: string;
  priceText: string | null;
  yearlyPriceText?: string | null;
  /** The number behind `priceText`, so the page can say «تبدأ من» without parsing a sentence. */
  monthlyPriceEgp?: number | null;
  isTrial?: boolean;
  items: Array<{ key: string; nameAr: string }>;
};
/**
 * One level as «خطط العيادة» publishes it: its name and its lines. A level carries no price — the price belongs to the
 * stage that sells the package — so this list is the fallback for a site whose stages are all hidden, and a clinic then
 * still reads what the packages are, in the owner's own words.
 */
type PlanLevel = { plan: string; nameAr: string; featuresAr: string };
type Specialty = { key: string; nameAr: string; kind: string };
/** The types that need a section chosen: a pharmacy, a lab or a radiology centre is its own section already. */
const NEEDS_SPECIALTY = new Set(['CLINIC', 'INDIVIDUAL_PRACTICE', 'MEDICAL_COMPLEX']);
/**
 * Every kind of place that keeps its own page. A pharmacy joins exactly like a clinic: the same account, the same
 * review, the same approval. What differs is what the account is for afterwards - products and prices instead of
 * services and appointment slots - so the words around the form follow the type.
 */
const TYPES: Record<string, string> = {
  CLINIC: 'عيادة',
  INDIVIDUAL_PRACTICE: 'طبيب في عيادته',
  LABORATORY: 'معمل تحاليل',
  RADIOLOGY: 'مركز أشعة',
  PHARMACY: 'صيدلية',
};
/** What the owner will fill in after approval, in the words that fit the place. */
const WORK_AFTER_APPROVAL: Record<string, string> = {
  PHARMACY: 'منتجاتك وأسعارك ومواعيد العمل',
  LABORATORY: 'التحاليل وأسعارها ومواعيد العمل',
  RADIOLOGY: 'الأشعة وأسعارها ومواعيد العمل',
};
const workAfterApproval = (type: string) => WORK_AFTER_APPROVAL[type] ?? 'الخدمات والمواعيد';

export default function RegisterClinicPage() {
  const [villages, setVillages] = useState<Village[]>([]);
  // The sections the directory already uses, in its own Arabic. The form offers these and nothing else, so a place
  // lands in a section a patient can browse instead of «تخصص غير محدد».
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [f, setF] = useState({
    ownerName: '',
    identifier: '',
    password: '',
    clinicName: '',
    type: 'CLINIC',
    villageId: '',
    addressLine: '',
    phone: '',
    specialtyAr: '',
  });
  const [msg, setMsg] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  // The password is typed twice on a phone before it is ever used, so the same reveal the login screens have is here.
  const [showPw, setShowPw] = useState(false);
  // The packages a place can be on, in the words and the order he set in the panel, with the features that are really
  // in each one. The list is what the server publishes, so hiding a stage in the panel hides its card here.
  const [stages, setStages] = useState<PlanStage[]>([]);
  // «إظهار الأسعار على الموقع»: off means no price is printed on any card here, only when it is decided.
  const [showPrices, setShowPrices] = useState(false);
  // The one-time fee and the pilot count travel with the same switch: while prices are off the API sends neither.
  const [setupFeeText, setSetupFeeText] = useState<string | null>(null);
  // The trial's length in days, as the server publishes it: the «تبدأ من» line names it, and a site that never set it
  // prints the price alone instead of inventing a number.
  const [trialDays, setTrialDays] = useState<number | null>(null);
  const [freePilotText, setFreePilotText] = useState<string | null>(null);
  // The levels, and whether their prices may be printed: the fallback list, read from the same switch as the cards.
  const [plans, setPlans] = useState<PlanLevel[]>([]);
  const [pricesVisible, setPricesVisible] = useState(false);
  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch(`${apiBase}/public/plan-stages`);
        if (!r.ok) return;
        const data = (await r.json()) as {
          stages?: PlanStage[];
          showPrices?: boolean;
          setupFeeText?: string | null;
          freePilotText?: string | null;
          trialDays?: number;
        };
        if (Array.isArray(data.stages) && data.stages.length) setStages(data.stages);
        setTrialDays(typeof data.trialDays === 'number' && data.trialDays > 0 ? data.trialDays : null);
        setShowPrices(data.showPrices === true);
        setSetupFeeText(typeof data.setupFeeText === 'string' ? data.setupFeeText : null);
        setFreePilotText(typeof data.freePilotText === 'string' ? data.freePilotText : null);
      } catch {
        /* offline: the page then says nothing about the packages */
      }
      try {
        const levels = await fetch(`${apiBase}/public/plan-settings`);
        if (!levels.ok) return;
        const data = (await levels.json()) as { levels?: PlanLevel[]; pricesVisible?: boolean };
        if (Array.isArray(data.levels) && data.levels.length) setPlans(data.levels);
        setPricesVisible(data.pricesVisible === true);
      } catch {
        /* offline: no fallback list, and the page says nothing about the levels */
      }
    })();
  }, []);
  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch(`${apiBase}/directory/areas`);
        if (r.ok) setVillages(((await r.json()) as { items: Village[] }).items);
      } catch {
        /* offline */
      }
    })();
  }, []);
  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch(`${apiBase}/directory/specialties`);
        if (!r.ok) return;
        const data = (await r.json()) as { items?: Specialty[] };
        setSpecialties((data.items ?? []).filter((s) => s.kind === 'SPECIALITY'));
      } catch {
        /* offline: the form then asks for no section, and the admin sets it on approval */
      }
    })();
  }, []);
  const set = (k: keyof typeof f, v: string) => setF((c) => ({ ...c, [k]: v }));
  // A section is only asked for while the directory can offer one: with the browse layer off the list is empty, and
  // asking for a choice nobody can make would block the form.
  const needsSpecialty = NEEDS_SPECIALTY.has(f.type) && specialties.length > 0;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setMsg('');
    if (f.password.length < 12 || !/[0-9]/.test(f.password) || !/[^0-9]/.test(f.password)) {
      setMsg('يجب أن تكون كلمة المرور 12 حرفًا على الأقل وتتضمن أرقامًا وحروفًا.');
      return;
    }
    if (!f.villageId) {
      setMsg('اختر البلد.');
      return;
    }
    if (needsSpecialty && !f.specialtyAr) {
      setMsg('اختر التخصص.');
      return;
    }
    setBusy(true);
    try {
      const body = {
        ...f,
        phone: f.phone.trim() || undefined,
        identifier: f.identifier.trim(),
        specialtyAr: needsSpecialty ? f.specialtyAr : undefined,
      };
      const r = await fetch(`${apiBase}/public/clinic-signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (r.ok) setDone(true);
      else
        setMsg(
          r.status === 409
            ? 'هذا البريد أو رقم الموبايل مسجل من قبل. ادخل من صفحة الموظفين.'
            : r.status === 429
              ? 'محاولات كثيرة. حاول بعد ساعة.'
              : 'راجع البيانات (البريد أو رقم الموبايل وكلمة المرور).',
        );
    } catch {
      setMsg('حدثت مشكلة في الاتصال. حاول مرة أخرى.');
    }
    setBusy(false);
  }

  // The cheapest package that is actually on sale: a trial stage is free by definition, so it is not a starting price.
  const paidPrices = stages
    .filter((stage) => !stage.isTrial && typeof stage.monthlyPriceEgp === 'number' && stage.monthlyPriceEgp > 0)
    .map((stage) => stage.monthlyPriceEgp as number);
  const fromPrice = paidPrices.length ? Math.min(...paidPrices) : null;

  return (
    <main className="shell manage-page">
      <SiteHeader />
      <section className="results-head page-head">
        <LoginHero
          className="signup-hero"
          title="سجّل عيادتك أو معملك أو صيدليتك"
          intro="حسابك أولًا، ثم بيانات المكان. تراجع الإدارة الطلب وتفعّل المكان، ولا يظهر للناس إلا بعد التوثيق."
        />
        {/* One line, before the form asks for anything: what a place starts at. The number is the cheapest package that
            is really on sale — a trial stage has no price to start from, and while the price switch is off the page
            says nothing at all. */}
        {showPrices && fromPrice !== null && (
          <p className="page-head-sub" data-plan-from-price>
            الأسعار بتبدأ من <strong>{arabicDigits(fromPrice)} جنيه في الشهر</strong>
            {trialDays !== null ? `، وأول ${arabicDigits(trialDays)} يوم تجربة.` : '.'}
          </p>
        )}
        {done ? (
          <div className="empty-state" role="status">
            <h2>وصلنا طلبك</h2>
            <p>
              ستراجع الإدارة البيانات وتفعّل المكان. ويمكنك الدخول من صفحة الموظفين بالبريد أو رقم الموبايل وكلمة المرور، وتجهيز{' '}
              {workAfterApproval(f.type)}. ولا يظهر المكان للناس إلا بعد التوثيق.
            </p>
            <p>
              <a className="btn btn-brand" href="/staff">
                دخول الموظفين
              </a>
            </p>
          </div>
        ) : (
          <form className="manage-form form-stack" id="signup" onSubmit={submit}>
            {/* Two groups, because there are two things to do: an account to sign in with, and a place to publish. */}
            <fieldset className="form-group">
              <legend>بياناتك</legend>
              <label>
                اسمك
                <input required minLength={2} value={f.ownerName} onChange={(e) => set('ownerName', e.target.value)} />
              </label>
              <label>
                البريد الإلكتروني أو رقم الموبايل (للدخول)
                <input required dir="ltr" value={f.identifier} onChange={(e) => set('identifier', e.target.value)} />
              </label>
              <label>
                كلمة المرور (12 حرف على الأقل، أرقام وحروف)
                <span className="signup-pw">
                  <input
                    required
                    type={showPw ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={f.password}
                    onChange={(e) => set('password', e.target.value)}
                  />
                  <button
                    type="button"
                    className="login-reveal"
                    onClick={() => setShowPw((v) => !v)}
                    aria-pressed={showPw}
                    aria-label={showPw ? 'إخفاء' : 'إظهار'}
                    title={showPw ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  >
                    <EyeMark off={showPw} />
                  </button>
                </span>
              </label>
            </fieldset>
            <fieldset className="form-group">
              <legend>بيانات المكان</legend>
              <label>
                اسم المكان
                <input required minLength={2} value={f.clinicName} onChange={(e) => set('clinicName', e.target.value)} />
              </label>
              <label>
                النوع
                <select
                  value={f.type}
                  onChange={(e) => {
                    const type = e.target.value;
                    setF((c) => ({ ...c, type, specialtyAr: NEEDS_SPECIALTY.has(type) ? c.specialtyAr : '' }));
                  }}
                >
                  {Object.entries(TYPES).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              {needsSpecialty && (
                <label>
                  التخصص
                  <select required value={f.specialtyAr} onChange={(e) => set('specialtyAr', e.target.value)}>
                    <option value="">اختر التخصص</option>
                    {specialties.map((s) => (
                      <option key={s.key} value={s.nameAr}>
                        {s.nameAr}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {f.type === 'PHARMACY' && (
                <p className="note" data-type-hint>
                  الصيدلية مش بمواعيد حجز: بعد التفعيل هتضيف منتجاتك وأسعارك ومواعيد العمل، وهتظهر للناس بصفحة كاملة على الموقع.
                </p>
              )}
              <label>
                البلد
                <select required value={f.villageId} onChange={(e) => set('villageId', e.target.value)}>
                  <option value="">اختر</option>
                  {villages.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.districtNameAr && v.districtNameAr !== v.nameAr ? `${v.nameAr} (${v.districtNameAr})` : v.nameAr}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                العنوان بالتفصيل
                <input required minLength={3} value={f.addressLine} onChange={(e) => set('addressLine', e.target.value)} />
              </label>
              <label>
                هاتف المكان (اختياري)
                <input dir="ltr" inputMode="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} />
              </label>
            </fieldset>
            <button type="submit" disabled={busy} aria-busy={busy}>
              {busy ? 'جارٍ الإرسال...' : 'إرسال الطلب'}
            </button>
            {msg && <p className="manage-message">{msg}</p>}
          </form>
        )}
        {stages.length > 0 && (
          <section className="form-group" data-plan-options aria-label="خطط العيادة">
            <h2 className="page-title" style={{ fontSize: 'var(--fs-h3)' }}>
              خطط العيادة
            </h2>
            <p className="page-head-sub">اختر الباقة اللي تناسبك، وتقدر تنقل بينها في أي وقت.</p>
            <div className="plan-cards">
              {stages.map((stage) => (
                <PlanCard key={stage.key} stage={stage} showPrice={showPrices} />
              ))}
            </div>
            {showPrices && (setupFeeText || freePilotText) && (
              <p className="note" data-plan-join-terms>
                {[setupFeeText, freePilotText].filter(Boolean).join(' — ')}.
              </p>
            )}
          </section>
        )}
        {/* The fallback: a site whose stages are all hidden still tells a clinic what the packages are. No price is
            printed here — a level carries no price, and the one switch that publishes prices is in the stages tab. */}
        {stages.length === 0 && plans.length > 0 && (
          <fieldset className="form-group" data-plan-options>
            <legend>خطط العيادة</legend>
            {!pricesVisible && <p className="note">الأسعار لسه مش نهائية، وهنعلنها قبل ما تسجّل.</p>}
            <ul>
              {plans.map((level) => (
                <li key={level.plan}>
                  <strong>{level.nameAr}</strong> — {level.featuresAr}
                </li>
              ))}
            </ul>
          </fieldset>
        )}
      </section>
    </main>
  );
}
