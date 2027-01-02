'use client';

import { useCallback, useEffect, useState } from 'react';
import { arabicDigits } from '../_lib/digits';
import { formatPrice } from '../_lib/facility';

/**
 * «وحدات العيادة»: the extra screens a clinic gets from what it does.
 *
 * A dental clinic keeps its consumables, its procedure templates and the money on each case; a physiotherapy clinic
 * keeps packages, treatment plans and the sessions on each plan. Both are behind two switches — the platform's and the
 * clinic's own — so this panel asks first what is open and draws only that. A closed module is one line saying why, not
 * an empty screen that looks broken.
 */
type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: Record<string, unknown> }>;

type State = {
  kind: 'DENTAL' | 'PHYSIO' | null;
  dental: { platform: boolean; clinic: boolean; open: boolean };
  physio: { platform: boolean; clinic: boolean; open: boolean };
};
type Material = {
  id: string;
  nameAr: string;
  unitAr: string;
  quantity: number;
  minQuantity: number;
  unitCost: number | null;
  low: boolean;
};
type Template = { id: string; nameAr: string; defaultPrice: number | null; materialCost: number | null; notesAr: string | null };
type DentalCase = {
  id: string;
  procedureAr: string;
  patientLabel: string | null;
  price: number;
  materialCost: number;
  labCost: number;
  otherCost: number;
  margin: number;
  status: string;
  createdAt: string;
};
type Summary = { cases: number; open: number; revenue: number; cost: number; margin: number };
type Pack = { id: string; nameAr: string; sessionsCount: number; price: number | null };
type Session = { id: string; number: number; scheduledAt: string | null; attendedAt: string | null; noteAr: string | null };
type Plan = {
  id: string;
  patientLabel: string;
  diagnosisAr: string | null;
  totalSessions: number;
  done: number;
  status: string;
  price: number | null;
  packageName: string | null;
  sessions: Session[];
};

const egp = (value: number | null) => (value === null ? '—' : formatPrice(value, 'EGP'));
const day = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium' }).format(new Date(iso)) : '';
const STATUS_AR: Record<string, string> = { OPEN: 'مفتوحة', CLOSED: 'مقفولة', ACTIVE: 'شغالة', DONE: 'خلصت', STOPPED: 'متوقفة' };

export default function ClinicModulesPanel({ call, organizationId, branchId }: { call: Call; organizationId: string; branchId: string }) {
  const [state, setState] = useState<State | null>(null);
  const [msg, setMsg] = useState('');
  const base = `/organizations/${organizationId}/modules`;

  const loadState = useCallback(
    async (signal?: AbortSignal) => {
      const r = await call(base, 'GET', undefined, signal);
      if (signal?.aborted) return;
      if (r.ok) setState(r.data as unknown as State);
      else setMsg('مقدرناش نقرا وحدات العيادة دلوقتي.');
    },
    [base, call],
  );

  // The desk moves between panels all day: the read of the clinic's modules goes with the panel.
  useEffect(() => {
    const controller = new AbortController();
    void loadState(controller.signal);
    return () => controller.abort();
  }, [loadState]);

  if (!state) return <p className="note">بنقرا وحدات العيادة…</p>;

  if (!state.dental.open && !state.physio.open)
    return (
      <div className="manage-form" data-modules-closed>
        <div className="section-heading">
          <h2>وحدات العيادة</h2>
          <span>مقفولة</span>
        </div>
        <p className="hint">
          {state.kind === null
            ? 'نوع العيادة لسه مش محدد، عشان كده مفيش وحدة متاحة. إدارة ميعاد بتحدد النوع من ملف العيادة في لوحة التحكم.'
            : state.dental.platform === false && state.kind === 'DENTAL'
              ? 'وحدة الأسنان مقفولة على مستوى المنصة دلوقتي.'
              : state.physio.platform === false && state.kind === 'PHYSIO'
                ? 'وحدة العلاج الطبيعي مقفولة على مستوى المنصة دلوقتي.'
                : 'وحدات العيادة مقفولة للعيادة دي. إدارة ميعاد بتفتحها من ملف العيادة في لوحة التحكم.'}
        </p>
      </div>
    );

  return (
    <div className="manage-form" data-modules-panel>
      <div className="section-heading">
        <h2>وحدات العيادة</h2>
        <span>{state.kind === 'DENTAL' ? 'عيادة أسنان' : state.kind === 'PHYSIO' ? 'عيادة علاج طبيعي' : ''}</span>
      </div>
      {msg && (
        <p className="manage-message" role="status">
          {msg}
        </p>
      )}
      {state.dental.open && <DentalSection call={call} base={base} branchId={branchId} setMsg={setMsg} />}
      {state.physio.open && <PhysioSection call={call} base={base} branchId={branchId} setMsg={setMsg} />}
    </div>
  );
}

/** The dental clinic's three screens: what it uses up, what it does often, and what each case made. */
function DentalSection({ call, base, branchId, setMsg }: { call: Call; base: string; branchId: string; setMsg: (m: string) => void }) {
  const [materials, setMaterials] = useState<Material[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [cases, setCases] = useState<DentalCase[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [busy, setBusy] = useState(false);
  const [material, setMaterial] = useState({ nameAr: '', unitAr: 'علبة', quantity: '0', minQuantity: '0', unitCost: '' });
  const [template, setTemplate] = useState({ nameAr: '', defaultPrice: '', materialCost: '' });
  const [dentalCase, setDentalCase] = useState({
    procedureAr: '',
    patientLabel: '',
    price: '',
    materialCost: '',
    labCost: '',
    otherCost: '',
  });

  const load = useCallback(async () => {
    const [m, t, c, s] = await Promise.all([
      call(`${base}/dental/materials`),
      call(`${base}/dental/templates`),
      call(`${base}/dental/cases`),
      call(`${base}/dental/summary`),
    ]);
    if (m.ok) setMaterials(m.data as unknown as Material[]);
    if (t.ok) setTemplates(t.data as unknown as Template[]);
    if (c.ok) setCases(c.data as unknown as DentalCase[]);
    if (s.ok) setSummary(s.data as unknown as Summary);
  }, [base, call]);
  useEffect(() => {
    void load();
  }, [load]);

  const num = (value: string) => (value.trim() === '' ? undefined : Number(value));

  async function addMaterial() {
    setBusy(true);
    const r = await call(`${base}/dental/materials`, 'POST', {
      nameAr: material.nameAr,
      unitAr: material.unitAr,
      quantity: Number(material.quantity || 0),
      minQuantity: Number(material.minQuantity || 0),
      unitCost: num(material.unitCost),
    });
    setBusy(false);
    if (!r.ok) return setMsg('مقدرناش نحفظ المستهلك. اتأكد من الاسم والكمية.');
    setMaterial({ nameAr: '', unitAr: 'علبة', quantity: '0', minQuantity: '0', unitCost: '' });
    setMsg('اتحفظ في المخزون.');
    await load();
  }

  async function use(item: Material) {
    const answer = window.prompt(`كام ${item.unitAr} استخدمت من ${item.nameAr}؟ (المخزون ${item.quantity})`, '1');
    if (!answer) return;
    const quantity = Number(answer);
    if (!Number.isInteger(quantity) || quantity <= 0) return setMsg('اكتب رقم صحيح أكبر من صفر.');
    const r = await call(`${base}/dental/materials/${item.id}/use`, 'POST', { quantity });
    if (!r.ok) return setMsg(`مقدرناش نخصم. المخزون فيه ${item.quantity} بس.`);
    setMsg(`اتخصم من المخزون، فاضل ${(r.data as { quantity?: number }).quantity ?? item.quantity - quantity}.`);
    await load();
  }

  async function hideMaterial(item: Material) {
    if (!window.confirm(`تشيل ${item.nameAr} من المخزون؟`)) return;
    const r = await call(`${base}/dental/materials/${item.id}`, 'PATCH', { isActive: false });
    if (!r.ok) return setMsg('مقدرناش نشيله.');
    setMsg('اتشال من القايمة.');
    await load();
  }

  async function addTemplate() {
    setBusy(true);
    const r = await call(`${base}/dental/templates`, 'POST', {
      nameAr: template.nameAr,
      defaultPrice: num(template.defaultPrice),
      materialCost: num(template.materialCost),
    });
    setBusy(false);
    if (!r.ok) return setMsg('مقدرناش نحفظ القالب.');
    setTemplate({ nameAr: '', defaultPrice: '', materialCost: '' });
    setMsg('اتحفظ القالب.');
    await load();
  }

  async function addCase() {
    setBusy(true);
    const r = await call(`${base}/dental/branches/${branchId}/cases`, 'POST', {
      procedureAr: dentalCase.procedureAr,
      patientLabel: dentalCase.patientLabel || null,
      price: Number(dentalCase.price || 0),
      materialCost: Number(dentalCase.materialCost || 0),
      labCost: Number(dentalCase.labCost || 0),
      otherCost: Number(dentalCase.otherCost || 0),
    });
    setBusy(false);
    if (!r.ok) return setMsg('مقدرناش نحفظ الحالة. اكتب اسم الإجراء على الأقل.');
    setDentalCase({ procedureAr: '', patientLabel: '', price: '', materialCost: '', labCost: '', otherCost: '' });
    setMsg('اتحفظت الحالة.');
    await load();
  }

  async function closeCase(item: DentalCase) {
    const r = await call(`${base}/dental/cases/${item.id}`, 'PATCH', { status: item.status === 'CLOSED' ? 'OPEN' : 'CLOSED' });
    if (!r.ok) return setMsg('مقدرناش نغيّر حالة الحالة.');
    await load();
  }

  async function removeCase(item: DentalCase) {
    if (!window.confirm(`تحذف حالة «${item.procedureAr}»؟ مش هترجع.`)) return;
    const r = await call(`${base}/dental/cases/${item.id}`, 'DELETE');
    if (!r.ok) return setMsg('مقدرناش نحذف الحالة.');
    setMsg('اتحذفت.');
    await load();
  }

  return (
    <section className="module-section" data-dental-section>
      <h3>وحدة الأسنان</h3>
      {summary && (
        <p className="hint" data-dental-summary>
          {arabicDigits(summary.cases)} حالة ({arabicDigits(summary.open)} مفتوحة) · الإيراد {egp(summary.revenue)} · التكلفة{' '}
          {egp(summary.cost)} · الفاضل <strong>{egp(summary.margin)}</strong>
        </p>
      )}

      <h4>المخزون</h4>
      {materials.length === 0 ? (
        <p className="note">مفيش مستهلكات مسجلة لسه.</p>
      ) : (
        <ul className="module-list" data-material-list>
          {materials.map((item) => (
            <li key={item.id} data-material={item.id}>
              <span>
                <strong>{item.nameAr}</strong>
                <span className="hint">
                  {' '}
                  · {arabicDigits(item.quantity)} {item.unitAr}
                  {item.low ? ' · قرب يخلص' : ''}
                  {item.unitCost !== null ? ` · ${egp(item.unitCost)} للوحدة` : ''}
                </span>
              </span>
              <span className="inline-actions">
                <button type="button" className="btn btn-ghost" onClick={() => void use(item)}>
                  استخدم
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => void hideMaterial(item)}>
                  شيل
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="module-form">
        <input
          aria-label="اسم المستهلك"
          placeholder="اسم المستهلك"
          value={material.nameAr}
          onChange={(e) => setMaterial({ ...material, nameAr: e.target.value })}
        />
        <input
          aria-label="الوحدة"
          placeholder="الوحدة"
          value={material.unitAr}
          onChange={(e) => setMaterial({ ...material, unitAr: e.target.value })}
        />
        <input
          aria-label="الكمية"
          inputMode="numeric"
          placeholder="الكمية"
          value={material.quantity}
          onChange={(e) => setMaterial({ ...material, quantity: e.target.value })}
        />
        <input
          aria-label="الحد الأدنى"
          inputMode="numeric"
          placeholder="الحد الأدنى"
          value={material.minQuantity}
          onChange={(e) => setMaterial({ ...material, minQuantity: e.target.value })}
        />
        <input
          aria-label="سعر الوحدة"
          inputMode="decimal"
          placeholder="سعر الوحدة"
          value={material.unitCost}
          onChange={(e) => setMaterial({ ...material, unitCost: e.target.value })}
        />
        <button
          type="button"
          className="btn btn-brand"
          disabled={busy || material.nameAr.trim().length < 2}
          onClick={() => void addMaterial()}
        >
          ضيف للمخزون
        </button>
      </div>

      <h4>قوالب الإجراءات</h4>
      {templates.length === 0 ? (
        <p className="note">مفيش قوالب لسه.</p>
      ) : (
        <ul className="module-list" data-template-list>
          {templates.map((item) => (
            <li key={item.id} data-template={item.id}>
              <span>
                <strong>{item.nameAr}</strong>
                <span className="hint">
                  {' '}
                  · {egp(item.defaultPrice)}
                  {item.materialCost !== null ? ` · خامات ${egp(item.materialCost)}` : ''}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="module-form">
        <input
          aria-label="اسم الإجراء"
          placeholder="اسم الإجراء"
          value={template.nameAr}
          onChange={(e) => setTemplate({ ...template, nameAr: e.target.value })}
        />
        <input
          aria-label="السعر"
          inputMode="decimal"
          placeholder="السعر"
          value={template.defaultPrice}
          onChange={(e) => setTemplate({ ...template, defaultPrice: e.target.value })}
        />
        <input
          aria-label="تكلفة الخامات"
          inputMode="decimal"
          placeholder="تكلفة الخامات"
          value={template.materialCost}
          onChange={(e) => setTemplate({ ...template, materialCost: e.target.value })}
        />
        <button
          type="button"
          className="btn btn-brand"
          disabled={busy || template.nameAr.trim().length < 2}
          onClick={() => void addTemplate()}
        >
          ضيف قالب
        </button>
      </div>

      <h4>الحالات والفلوس</h4>
      {cases.length === 0 ? (
        <p className="note">مفيش حالات مسجلة لسه.</p>
      ) : (
        <ul className="module-list" data-case-list>
          {cases.map((item) => (
            <li key={item.id} data-case={item.id}>
              <span>
                <strong>{item.procedureAr}</strong>
                {item.patientLabel ? ` · ${item.patientLabel}` : ''}
                <span className="hint">
                  {' '}
                  · {egp(item.price)} − {egp(item.materialCost + item.labCost + item.otherCost)} = <strong>{egp(item.margin)}</strong> ·{' '}
                  {STATUS_AR[item.status] ?? item.status} · {day(item.createdAt)}
                </span>
              </span>
              <span className="inline-actions">
                <button type="button" className="btn btn-ghost" onClick={() => void closeCase(item)}>
                  {item.status === 'CLOSED' ? 'افتحها' : 'اقفلها'}
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => void removeCase(item)}>
                  احذف
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="module-form">
        <input
          aria-label="الإجراء"
          placeholder="الإجراء"
          value={dentalCase.procedureAr}
          onChange={(e) => setDentalCase({ ...dentalCase, procedureAr: e.target.value })}
        />
        <input
          aria-label="اسم الحالة"
          placeholder="اسم الحالة (اختياري)"
          value={dentalCase.patientLabel}
          onChange={(e) => setDentalCase({ ...dentalCase, patientLabel: e.target.value })}
        />
        <input
          aria-label="السعر"
          inputMode="decimal"
          placeholder="السعر"
          value={dentalCase.price}
          onChange={(e) => setDentalCase({ ...dentalCase, price: e.target.value })}
        />
        <input
          aria-label="الخامات"
          inputMode="decimal"
          placeholder="الخامات"
          value={dentalCase.materialCost}
          onChange={(e) => setDentalCase({ ...dentalCase, materialCost: e.target.value })}
        />
        <input
          aria-label="المعمل"
          inputMode="decimal"
          placeholder="المعمل"
          value={dentalCase.labCost}
          onChange={(e) => setDentalCase({ ...dentalCase, labCost: e.target.value })}
        />
        <input
          aria-label="مصاريف تانية"
          inputMode="decimal"
          placeholder="مصاريف تانية"
          value={dentalCase.otherCost}
          onChange={(e) => setDentalCase({ ...dentalCase, otherCost: e.target.value })}
        />
        <button
          type="button"
          className="btn btn-brand"
          disabled={busy || dentalCase.procedureAr.trim().length < 2}
          onClick={() => void addCase()}
        >
          ضيف حالة
        </button>
      </div>
      <p className="hint">
        الحساب ده للعيادة نفسها: السعر اللي اتدفع ناقص الخامات والمعمل والمصاريف. مفيش أي بيانات مريض بتتخزن هنا غير الاسم اللي إنت كتبته.
      </p>
    </section>
  );
}

/** The physiotherapy clinic: packages, plans, and the sessions on each plan. */
function PhysioSection({ call, base, branchId, setMsg }: { call: Call; base: string; branchId: string; setMsg: (m: string) => void }) {
  const [packages, setPackages] = useState<Pack[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [busy, setBusy] = useState(false);
  const [pack, setPack] = useState({ nameAr: '', sessionsCount: '10', price: '' });
  const [plan, setPlan] = useState({ patientLabel: '', totalSessions: '10', packageId: '', diagnosisAr: '', price: '' });

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const [p, l] = await Promise.all([
        call(`${base}/physio/packages`, 'GET', undefined, signal),
        call(`${base}/physio/plans`, 'GET', undefined, signal),
      ]);
      if (signal?.aborted) return;
      if (p.ok) setPackages(p.data as unknown as Pack[]);
      if (l.ok) setPlans(l.data as unknown as Plan[]);
    },
    [base, call],
  );
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function addPackage() {
    setBusy(true);
    const r = await call(`${base}/physio/packages`, 'POST', {
      nameAr: pack.nameAr,
      sessionsCount: Number(pack.sessionsCount || 0),
      price: pack.price.trim() === '' ? null : Number(pack.price),
    });
    setBusy(false);
    if (!r.ok) return setMsg('مقدرناش نحفظ الباكدج. عدد الجلسات لازم يكون ١ على الأقل.');
    setPack({ nameAr: '', sessionsCount: '10', price: '' });
    setMsg('اتحفظ الباكدج.');
    await load();
  }

  async function addPlan() {
    setBusy(true);
    const r = await call(`${base}/physio/branches/${branchId}/plans`, 'POST', {
      patientLabel: plan.patientLabel,
      totalSessions: Number(plan.totalSessions || 0),
      packageId: plan.packageId || null,
      diagnosisAr: plan.diagnosisAr || null,
      price: plan.price.trim() === '' ? null : Number(plan.price),
    });
    setBusy(false);
    if (!r.ok) return setMsg('مقدرناش نحفظ الخطة. اكتب اسم الحالة وعدد الجلسات.');
    setPlan({ patientLabel: '', totalSessions: '10', packageId: '', diagnosisAr: '', price: '' });
    setMsg('اتحفظت الخطة.');
    await load();
  }

  async function addSession(item: Plan) {
    const r = await call(`${base}/physio/plans/${item.id}/sessions`, 'POST', {});
    if (!r.ok) return setMsg('مقدرناش نضيف جلسة.');
    await load();
  }

  async function mark(item: Plan, session: Session) {
    const r = await call(`${base}/physio/plans/${item.id}/sessions/${session.id}`, 'PATCH', { attended: !session.attendedAt });
    if (!r.ok) return setMsg('مقدرناش نسجل الحضور.');
    const data = r.data as { done?: boolean };
    setMsg(data.done ? 'الجلسة الأخيرة اتسجلت، والخطة اتقفلت لوحدها.' : 'اتسجل الحضور.');
    await load();
  }

  async function removePlan(item: Plan) {
    if (!window.confirm(`تحذف خطة ${item.patientLabel} وكل جلساتها؟`)) return;
    const r = await call(`${base}/physio/plans/${item.id}`, 'DELETE');
    if (!r.ok) return setMsg('مقدرناش نحذف الخطة.');
    setMsg('اتحذفت.');
    await load();
  }

  return (
    <section className="module-section" data-physio-section>
      <h3>وحدة العلاج الطبيعي</h3>

      <h4>الباكدجات</h4>
      {packages.length === 0 ? (
        <p className="note">مفيش باكدجات لسه.</p>
      ) : (
        <ul className="module-list" data-package-list>
          {packages.map((item) => (
            <li key={item.id} data-package={item.id}>
              <span>
                <strong>{item.nameAr}</strong>
                <span className="hint">
                  {' '}
                  · {arabicDigits(item.sessionsCount)} جلسة · {egp(item.price)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="module-form">
        <input
          aria-label="اسم الباكدج"
          placeholder="اسم الباكدج"
          value={pack.nameAr}
          onChange={(e) => setPack({ ...pack, nameAr: e.target.value })}
        />
        <input
          aria-label="عدد الجلسات"
          inputMode="numeric"
          placeholder="عدد الجلسات"
          value={pack.sessionsCount}
          onChange={(e) => setPack({ ...pack, sessionsCount: e.target.value })}
        />
        <input
          aria-label="السعر"
          inputMode="decimal"
          placeholder="السعر"
          value={pack.price}
          onChange={(e) => setPack({ ...pack, price: e.target.value })}
        />
        <button type="button" className="btn btn-brand" disabled={busy || pack.nameAr.trim().length < 2} onClick={() => void addPackage()}>
          ضيف باكدج
        </button>
      </div>

      <h4>خطط العلاج</h4>
      {plans.length === 0 ? (
        <p className="note">مفيش خطط لسه.</p>
      ) : (
        <ul className="module-list" data-plan-list>
          {plans.map((item) => (
            <li key={item.id} data-plan={item.id}>
              <span>
                <strong>{item.patientLabel}</strong>
                {item.diagnosisAr ? ` · ${item.diagnosisAr}` : ''}
                <span className="hint">
                  {' '}
                  · {arabicDigits(item.done)} من {arabicDigits(item.totalSessions)} جلسة · {STATUS_AR[item.status] ?? item.status}
                  {item.packageName ? ` · ${item.packageName}` : ''} · {egp(item.price)}
                </span>
                {item.sessions.length > 0 && (
                  <span className="inline-actions">
                    {item.sessions.map((session) => (
                      <button
                        key={session.id}
                        type="button"
                        className={session.attendedAt ? 'chip on' : 'chip'}
                        aria-pressed={!!session.attendedAt}
                        onClick={() => void mark(item, session)}
                        data-session={session.id}
                      >
                        {arabicDigits(session.number)}
                        {session.attendedAt ? ' ✓' : ''}
                      </button>
                    ))}
                  </span>
                )}
              </span>
              <span className="inline-actions">
                <button type="button" className="btn btn-ghost" onClick={() => void addSession(item)}>
                  جلسة
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => void removePlan(item)}>
                  احذف
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="module-form">
        <input
          aria-label="اسم الحالة"
          placeholder="اسم الحالة"
          value={plan.patientLabel}
          onChange={(e) => setPlan({ ...plan, patientLabel: e.target.value })}
        />
        <input
          aria-label="عدد الجلسات"
          inputMode="numeric"
          placeholder="عدد الجلسات"
          value={plan.totalSessions}
          onChange={(e) => setPlan({ ...plan, totalSessions: e.target.value })}
        />
        <select aria-label="الباكدج" value={plan.packageId} onChange={(e) => setPlan({ ...plan, packageId: e.target.value })}>
          <option value="">من غير باكدج</option>
          {packages.map((item) => (
            <option key={item.id} value={item.id}>
              {item.nameAr}
            </option>
          ))}
        </select>
        <input
          aria-label="التشخيص"
          placeholder="التشخيص (اختياري)"
          value={plan.diagnosisAr}
          onChange={(e) => setPlan({ ...plan, diagnosisAr: e.target.value })}
        />
        <input
          aria-label="السعر"
          inputMode="decimal"
          placeholder="السعر"
          value={plan.price}
          onChange={(e) => setPlan({ ...plan, price: e.target.value })}
        />
        <button
          type="button"
          className="btn btn-brand"
          disabled={busy || plan.patientLabel.trim().length < 2}
          onClick={() => void addPlan()}
        >
          ضيف خطة
        </button>
      </div>
      <p className="hint">الخطة اللي بتتفتح من باكدج بتاخد عدد جلساته وسعره، عشان الرقم اللي بيقولوا للمريض يبقى واحد.</p>
    </section>
  );
}
