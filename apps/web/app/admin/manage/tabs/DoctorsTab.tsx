'use client';

import { useCallback, useEffect, useState } from 'react';
import { DeleteBtn, ReasonBtn, EditBtn, errOf } from '../shared';
import { api } from '../shared';
import type { Json, Org, Doctor, Specialty } from '../types';
import { DoctorProfileEditor } from './DoctorProfileEditor';
import DoctorVideosPanel from '../../../_components/DoctorVideosPanel';
import { doctorName } from '../../../_lib/names';

/**
 * A doctor's specialties as chips: what he practises is shown on every row and set from the row itself, so an existing
 * doctor is fixed in the same place a new one is added, without opening his profile editor.
 */
function SpecialtyChips({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Specialty[];
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const nameOf = (id: string) => options.find((s) => s.id === id)?.nameAr ?? id;
  const addable = options.filter((s) => s.kind === 'SPECIALITY' && s.isActive && !value.includes(s.id));
  return (
    <div className="admin-specialties" role="group" aria-label={label}>
      <span className="note">{label}:</span> {value.length === 0 && <span className="admin-specialties-none">لسه مش محدد</span>}
      {value.map((id) => (
        <span className="chip on" key={id}>
          {nameOf(id)}
          <button type="button" aria-label={`شيل تخصص ${nameOf(id)}`} onClick={() => onChange(value.filter((x) => x !== id))}>
            ×
          </button>
        </span>
      ))}
      {value.length < 10 && (
        <select
          aria-label={`${label}: أضف تخصص`}
          value=""
          onChange={(e) => {
            if (e.target.value) onChange([...value, e.target.value]);
          }}
        >
          <option value="">أضف تخصص...</option>
          {addable.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nameAr}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

export function DoctorsTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [items, setItems] = useState<Doctor[]>([]);
  const [orgs, setOrgs] = useState<Org[]>([]);
  const [specialties, setSpecialties] = useState<Specialty[]>([]);
  const [f, setF] = useState({
    fullName: '',
    credentialRef: '',
    professionalBio: '',
    photoUrl: '',
    verification: 'UNVERIFIED',
    email: '',
    accountName: '',
    password: '',
    orgId: '',
    branchId: '',
    minutes: '20',
    specialtyIds: [] as string[],
  });
  // The doctor's income basis, typed per doctor and saved on its own: one setting, one place the number comes from.
  const [share, setShare] = useState<Record<string, string>>({});
  const load = useCallback(async () => {
    const [d, o, s] = await Promise.all([api('/manage/doctors'), api('/manage/organizations'), api('/manage/specialties')]);
    if (d.ok) setItems(d.data as Doctor[]);
    if (o.ok) setOrgs(o.data as Org[]);
    if (s.ok) setSpecialties(s.data as Specialty[]);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  return (
    <>
      <h2>إضافة طبيب</h2>
      <div className="manage-panel admin-form-grid">
        <input
          aria-label="اسم الطبيب"
          placeholder="اسم الطبيب"
          value={f.fullName}
          onChange={(e) => setF({ ...f, fullName: e.target.value })}
          style={{ padding: 8 }}
        />
        <input
          aria-label="مرجع الترخيص"
          placeholder="مرجع الترخيص (اختياري)"
          value={f.credentialRef}
          onChange={(e) => setF({ ...f, credentialRef: e.target.value })}
          style={{ padding: 8 }}
        />
        <input
          aria-label="نبذة"
          placeholder="نبذة (اختياري)"
          value={f.professionalBio}
          onChange={(e) => setF({ ...f, professionalBio: e.target.value })}
          style={{ padding: 8 }}
        />
        <input
          aria-label="رابط صورة الطبيب"
          placeholder="رابط صورة الطبيب (اختياري)"
          dir="ltr"
          value={f.photoUrl}
          onChange={(e) => setF({ ...f, photoUrl: e.target.value })}
          style={{ padding: 8 }}
        />
        <select aria-label="التوثيق" value={f.verification} onChange={(e) => setF({ ...f, verification: e.target.value })}>
          <option value="UNVERIFIED">غير موثق</option>
          <option value="VERIFIED">موثق</option>
        </select>
        <input
          aria-label="إيميل دخول الطبيب"
          placeholder="إيميل دخول الطبيب (اختياري)"
          value={f.email}
          onChange={(e) => setF({ ...f, email: e.target.value })}
          style={{ padding: 8 }}
        />
        <input
          aria-label="اسم صاحب الحساب"
          placeholder="اسم صاحب الحساب (اختياري)"
          value={f.accountName}
          onChange={(e) => setF({ ...f, accountName: e.target.value })}
          style={{ padding: 8 }}
        />
        <input
          aria-label="كلمة مرور مبدئي"
          placeholder="كلمة مرور مبدئي (8 حروف+، سيبه فاضي ونجيبه إحنا)"
          value={f.password}
          onChange={(e) => setF({ ...f, password: e.target.value })}
          style={{ padding: 8 }}
        />
        <label className="admin-field">
          <span>مدة الكشف (دقيقة)</span>
          <input
            aria-label="مدة الكشف بالدقايق"
            placeholder="مدة الكشف (دقيقة)"
            inputMode="numeric"
            value={f.minutes}
            onChange={(e) => setF({ ...f, minutes: e.target.value.replace(/\D/g, '') })}
          />
        </label>
        <select aria-label="المنشأة" value={f.orgId} onChange={(e) => setF({ ...f, orgId: e.target.value, branchId: '' })}>
          <option value="">بدون منشأة</option>
          {orgs.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
        <select aria-label="الفرع" value={f.branchId} onChange={(e) => setF({ ...f, branchId: e.target.value })}>
          <option value="">كل الفروع</option>
          {orgs
            .filter((o) => o.id === f.orgId)
            .flatMap((o) =>
              o.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              )),
            )}
        </select>
        <SpecialtyChips
          label="تخصصات الطبيب"
          options={specialties}
          value={f.specialtyIds}
          onChange={(ids) => setF({ ...f, specialtyIds: ids })}
        />
        <button
          type="button"
          className="admin-submit"
          onClick={async () => {
            const r = await api('/manage/doctors', 'POST', {
              fullName: f.fullName,
              credentialRef: f.credentialRef || undefined,
              professionalBio: f.professionalBio || undefined,
              photoUrl: f.photoUrl || undefined,
              verification: f.verification,
              email: f.email || undefined,
              accountName: f.accountName || undefined,
              temporaryPassword: f.password || undefined,
              organizationId: f.orgId || undefined,
              branchId: f.branchId || undefined,
              defaultAppointmentMinutes: f.minutes ? Number(f.minutes) : undefined,
              // A doctor without a specialty reaches patients as «بدون تخصص مسجل» and cannot be found by the section he
              // practises. The API always took this; the form was not sending it, so every doctor added here came out bare.
              specialtyIds: f.specialtyIds.length ? f.specialtyIds : undefined,
            });
            if (!r.ok) {
              setMsg(errOf(r.data as Json));
              return;
            }
            const d = r.data as { account?: { email: string; temporaryPassword?: string } | null };
            setMsg(
              `اتضاف الطبيب.${d.account?.temporaryPassword ? ` حساب الدخول: ${d.account.email} · كلمة مرور مبدئي: ${d.account.temporaryPassword} (يظهر مرة واحدة)` : d.account ? ` اتربط بحساب دخول: ${d.account.email}` : ''}`,
            );
            setF({
              fullName: '',
              credentialRef: '',
              professionalBio: '',
              photoUrl: '',
              verification: 'UNVERIFIED',
              email: '',
              accountName: '',
              password: '',
              orgId: '',
              branchId: '',
              minutes: '20',
              specialtyIds: [],
            });
            void load();
          }}
        >
          إضافة
        </button>
      </div>
      <h2>الأطباء ({items.length})</h2>
      <div className="results-list">
        {items.map((d) => (
          <article className="result-card" key={d.id}>
            <h2>
              د. {doctorName(d.fullName)}{' '}
              <span className="result-type">
                {d.verification === 'VERIFIED' ? 'موثق' : d.verification === 'REJECTED' ? 'مرفوض' : 'غير موثق'} · {d._count.services} خدمة
              </span>
            </h2>
            <p className="note">
              دخله:{' '}
              {d.incomeBasis === 'SHARE'
                ? `نسبة ${d.incomeSharePercent ?? 0}٪ من إيراد كشوفه (استثناء)`
                : 'سعر الكشف كامل × عدد الكشوف اللي عملها (اختيارك)'}
            </p>
            <p>
              {d.specialties.map((s) => s.specialty.nameAr).join('، ') || 'بدون تخصص'} · الفروع:{' '}
              {d.organizationLinks
                .filter((l) => l.isActive)
                .map((l) => `${l.branch.organization.name} - ${l.branch.name}`)
                .join('، ') || 'لا يوجد'}{' '}
              · {d.user ? `حساب دخول: ${d.user.email}` : 'من غير حساب دخول'}
            </p>
            <div className="result-meta" style={{ flexWrap: 'wrap' }}>
              <ReasonBtn
                label={d.verification === 'VERIFIED' ? 'إلغاء التوثيق' : 'توثيق'}
                onRun={async (reason) => {
                  const r = await api(`/doctors/${d.id}/review`, 'POST', {
                    decision: d.verification === 'VERIFIED' ? 'REJECTED' : 'VERIFIED',
                    reason,
                  });
                  if (!r.ok) return errOf(r.data as Json);
                  void load();
                  return '';
                }}
              />
              <select
                aria-label="ربط بفرع"
                value=""
                onChange={async (e) => {
                  if (!e.target.value) return;
                  const r = await api(`/manage/doctors/${d.id}/link`, 'POST', { branchId: e.target.value });
                  setMsg(r.ok ? 'تم الربط بالفرع.' : errOf(r.data as Json));
                  void load();
                }}
              >
                <option value="">ربط بفرع...</option>
                {orgs.flatMap((o) =>
                  o.branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {o.name} - {b.name}
                    </option>
                  )),
                )}
              </select>
              <SpecialtyChips
                label="تخصصات الطبيب"
                options={specialties}
                value={d.specialties.map((s) => s.specialty.id)}
                onChange={async (ids) => {
                  const r = await api(`/manage/doctors/${d.id}`, 'PATCH', { specialtyIds: ids });
                  setMsg(r.ok ? 'اتحفظت تخصصات الطبيب.' : errOf(r.data as Json));
                  void load();
                }}
              />
              <label className="admin-field">
                <span>دخل الطبيب (قرارك: سعر الكشف كامل)</span>
                <select
                  aria-label={`طريقة حساب دخل ${d.fullName}`}
                  value={d.incomeBasis === 'SHARE' ? 'SHARE' : 'PER_VISIT'}
                  onChange={async (e) => {
                    const basis = e.target.value;
                    const r = await api(
                      `/manage/doctors/${d.id}`,
                      'PATCH',
                      basis === 'SHARE'
                        ? { incomeBasis: 'SHARE', incomeSharePercent: Number(share[d.id] ?? d.incomeSharePercent ?? 40) }
                        : { incomeBasis: 'PER_VISIT' },
                    );
                    setMsg(
                      r.ok
                        ? basis === 'SHARE'
                          ? 'دخل الطبيب بقى نسبة من إيراد الكشوف.'
                          : 'دخل الطبيب بقى سعر الكشف × عدد الكشوف.'
                        : errOf(r.data as Json),
                    );
                    void load();
                  }}
                >
                  <option value="PER_VISIT">سعر الكشف كامل × عدد الكشوف (اختيارك)</option>
                  <option value="SHARE">نسبة من إيراد الكشوف (استثناء لطبيب متفق معاه على كده)</option>
                </select>
              </label>
              <input
                aria-label={`نسبة الطبيب ${d.fullName}`}
                placeholder="نسبة %"
                inputMode="numeric"
                style={{ width: 80, padding: 8 }}
                value={
                  share[d.id] ?? (d.incomeSharePercent === null || d.incomeSharePercent === undefined ? '' : String(d.incomeSharePercent))
                }
                onChange={(e) => setShare({ ...share, [d.id]: e.target.value.replace(/\D/g, '') })}
                onBlur={async () => {
                  const value = share[d.id];
                  if (value === undefined || value === '') return;
                  const r = await api(`/manage/doctors/${d.id}`, 'PATCH', { incomeBasis: 'SHARE', incomeSharePercent: Number(value) });
                  setMsg(r.ok ? 'اتحفظت نسبة الطبيب.' : errOf(r.data as Json));
                  void load();
                }}
              />
              <EditBtn
                fields={[
                  { key: 'fullName', label: 'الاسم', value: d.fullName },
                  { key: 'professionalBio', label: 'نبذة', value: d.professionalBio },
                  { key: 'credentialRef', label: 'رقم الترخيص/المرجع', value: d.credentialRef },
                  { key: 'photoUrl', label: 'رابط الصورة', value: d.photoUrl },
                ]}
                clearable={['professionalBio', 'credentialRef', 'photoUrl']}
                onSave={async (c, reason) => {
                  // The name stays required. The bio and the licence reference go as null when emptied; the photo link
                  // is emptied as it is, because the API turns an empty link into «no photo» on its own.
                  const body = {
                    ...c,
                    ...(c.professionalBio === '' ? { professionalBio: null } : {}),
                    ...(c.credentialRef === '' ? { credentialRef: null } : {}),
                  };
                  const r = await api(`/manage/doctors/${d.id}`, 'PATCH', body);
                  if (!r.ok) return errOf(r.data as Json);
                  setMsg('اتحفظ التعديل.');
                  void load();
                  return '';
                }}
              />{' '}
              <DeleteBtn
                name={d.fullName}
                onDelete={async (reason) => {
                  const r = await api(`/manage/doctors/${d.id}`, 'DELETE', { reason, confirmName: d.fullName });
                  if (!r.ok) return errOf(r.data as Json);
                  setMsg('اتحذف الطبيب.');
                  void load();
                  return '';
                }}
              />
            </div>
            <DoctorProfileEditor doctor={d} specialties={specialties} onSaved={() => void load()} />
            <DoctorVideosPanel path={`/manage/doctors/${d.id}/videos`} call={api} onChanged={() => void load()} />
          </article>
        ))}
      </div>
    </>
  );
}
