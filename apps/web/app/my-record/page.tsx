'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient, setCsrfToken } from '../_lib/api-client';
import { arabicDigits, arabicDate, arabicDateTime } from '../_lib/digits';
import { formatPrice, PRICE_UNVERIFIED_AR } from '../_lib/facility';
import { doctorName } from '../_lib/names';
import { phoneDisplay } from '../_lib/clinic';
import { serverErrorText } from '../_lib/server-error';
import SiteHeader from '../_components/SiteHeader';
import MedicalRecordPanel, { type MedicalRecord } from '../_components/MedicalRecordPanel';
import EntryScreen from './EntryScreen';
import PrescriptionShare from '../_components/PrescriptionShare';
import { useConfirm } from '../_lib/use-confirm';

/**
 * «ملفك عند ميعاد»: the patient's own file.
 *
 * Before the door opens the page is one number and one screen (see EntryScreen). After it opens the page is the record —
 * every visit filed under the patient's number, with the doctor's note on each one — plus the two things that keep the
 * file theirs: the devices that can open it, and the Google account or email they can add so a new phone does not need
 * the clinic again.
 *
 * Booking without any of this is untouched: nothing on the booking path reads this page or this account.
 */
const api = apiClient();

type Visit = {
  publicReference: string;
  patientName: string;
  status: string;
  mode: string;
  at: string;
  createdAt: string;
  facilityId: string;
  facilityName: string;
  clinicName: string;
  serviceName: string;
  doctorName: string | null;
  price: number | null;
  priceUnverified: boolean;
  currency: string;
  note: { body: string; updatedAt: string } | null;
};
/** One prescription as the patient reads it: the medicines, who wrote them, and where. */
type PatientPrescription = {
  id: string;
  diagnosis: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  doctorName: string | null;
  placeName: string | null;
  share: { token: string; expiresAt: string } | null;
  items: { id: string; name: string; dose: string | null; duration: string | null; instructions: string | null; dispensed: boolean }[];
};

type RecordData = {
  verified: boolean;
  verifiedAt: string | null;
  verifiedClinic: { branchName: string; facilityName: string } | null;
  count: number;
  clinics: number;
  firstVisitAt: string | null;
  lastVisitAt: string | null;
  visits: Visit[];
};
type Me = {
  fullName: string;
  phone: string;
  verified: boolean;
  verifiedAt: string | null;
  verifiedClinic: { branchName: string; facilityName: string } | null;
  createdAt: string;
};
type Device = { id: string; labelAr: string; verifiedVia: string; createdAt: string; lastSeenAt: string; current: boolean };
type Identity = { id: string; kind: 'GOOGLE' | 'EMAIL'; email: string; createdAt: string; lastUsedAt: string | null };

const STATUS_AR: Record<string, string> = {
  PENDING: 'طلب لسه بيتأكد',
  CONFIRMED: 'مؤكد',
  CHECKED_IN: 'وصل',
  COMPLETED: 'خلصت',
  CANCELLED: 'ملغي',
  NO_SHOW: 'ماحضرش',
  EXPIRED: 'انتهت مدة الطلب',
  REJECTED: 'مرفوض',
};
const statusTone = (status: string) =>
  ['CONFIRMED', 'CHECKED_IN', 'COMPLETED'].includes(status)
    ? 'is-confirmed'
    : ['CANCELLED', 'NO_SHOW', 'EXPIRED', 'REJECTED'].includes(status)
      ? 'is-cancelled'
      : 'is-pending';
const VIA_AR: Record<string, string> = {
  CLINIC_CODE: 'بكود من العيادة',
  GOOGLE: 'بجوجل',
  EMAIL_CODE: 'بكود على الإيميل',
  CLINIC: 'بكود من العيادة',
  EMAIL: 'بكود على الإيميل',
};

const money = (visit: Visit) =>
  visit.price === null ? (visit.priceUnverified ? PRICE_UNVERIFIED_AR : '') : formatPrice(visit.price, visit.currency);

export default function MyRecordPage() {
  const [checking, setChecking] = useState(true);
  const { confirm, dialog } = useConfirm();
  const [enabled, setEnabled] = useState(false);
  const [googleClientId, setGoogleClientId] = useState<string | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [record, setRecord] = useState<RecordData | null>(null);
  const [medical, setMedical] = useState<MedicalRecord | null>(null);
  const [prescriptions, setPrescriptions] = useState<PatientPrescription[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [identities, setIdentities] = useState<Identity[]>([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [emailStage, setEmailStage] = useState<'idle' | 'code'>('idle');
  const linkGoogleSlot = useRef<HTMLDivElement | null>(null);

  const loadAll = useCallback(async () => {
    const who = await api('/patient/me');
    if (!who.ok) {
      setMe(null);
      setRecord(null);
      return;
    }
    const health = await api('/health');
    if (health.ok) setCsrfToken((health.data as { csrfToken?: string | null }).csrfToken ?? '');
    setMe(who.data as Me);
    const [rec, dev, ids, med, rx] = await Promise.all([
      api('/patient/record'),
      api('/patient/devices'),
      api('/patient/identities'),
      api('/patient/medical-record'),
      api('/patient/prescriptions'),
    ]);
    if (rec.ok) setRecord(rec.data as RecordData);
    if (dev.ok) setDevices((dev.data as { devices?: Device[] }).devices ?? []);
    if (ids.ok) setIdentities((ids.data as { identities?: Identity[] }).identities ?? []);
    // The medical file is its own switch: a closed file leaves the page exactly as it was before this section existed.
    if (med.ok) setMedical(med.data as MedicalRecord);
    else setMedical(null);
    // «الروشتاتي» مفتاح لوحده: لو مقفول الصفحة بتفضل زي ما هي، من غير قسم فاضي.
    setPrescriptions(rx.ok ? ((rx.data as PatientPrescription[]) ?? []) : []);
  }, []);

  useEffect(() => {
    void (async () => {
      const status = await api('/patient/status');
      const open = status.ok && (status.data as { enabled?: boolean }).enabled === true;
      setEnabled(open);
      if (open) {
        const data = status.data as { googleClientId?: string | null; googleEnabled?: boolean };
        if (data.googleEnabled && data.googleClientId) setGoogleClientId(data.googleClientId);
        await loadAll();
      }
      setChecking(false);
    })();
  }, [loadAll]);

  /** Google, from inside the file: this is how a new device stops needing the clinic. */
  const linkGoogle = useCallback(
    async (credential: string) => {
      setBusy(true);
      const r = await api('/patient/identities/google', 'POST', { credential });
      setBusy(false);
      const data = (r.data ?? {}) as { email?: string; message?: string };
      if (!r.ok) {
        setMsg(serverErrorText(r.data, 'مقدرناش نربط حساب جوجل. جرّب تاني.'));
        return;
      }
      setMsg(`اتربط حساب جوجل ${data.email ?? ''}. من دلوقتي تقدر تدخل بيه من أي جهاز.`);
      await loadAll();
    },
    [loadAll],
  );

  useEffect(() => {
    if (!googleClientId || !me || !linkGoogleSlot.current) return;
    const target = linkGoogleSlot.current;
    const render = () => {
      if (!window.google?.accounts?.id) return;
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: (response: { credential?: string }) => {
          if (response.credential) void linkGoogle(response.credential);
        },
      });
      window.google.accounts.id.renderButton(target, { theme: 'outline', size: 'medium', text: 'continue_with', locale: 'ar', width: 220 });
    };
    if (window.google?.accounts?.id) {
      render();
      return;
    }
    const existing = document.getElementById('gsi-script');
    if (existing) {
      existing.addEventListener('load', render);
      return () => existing.removeEventListener('load', render);
    }
    const script = document.createElement('script');
    script.id = 'gsi-script';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.addEventListener('load', render);
    document.head.appendChild(script);
    return () => script.removeEventListener('load', render);
  }, [googleClientId, me, linkGoogle]);

  async function startEmailLink() {
    setMsg('');
    setBusy(true);
    const r = await api('/patient/identities/email/start', 'POST', { email: email.trim() });
    setBusy(false);
    if (!r.ok) {
      setMsg(serverErrorText(r.data, 'مقدرناش نبعت الكود. اتأكد من الإيميل.'));
      return;
    }
    setEmailStage('code');
    setMsg('بعتنا كود من ٦ أرقام على الإيميل. اكتبه هنا.');
  }

  async function confirmEmailLink() {
    setMsg('');
    setBusy(true);
    const r = await api('/patient/identities/email/confirm', 'POST', { email: email.trim(), code: emailCode.trim() });
    setBusy(false);
    if (!r.ok) {
      setMsg(serverErrorText(r.data, 'الكود مش صح أو انتهى. اطلب كود جديد.'));
      return;
    }
    setEmail('');
    setEmailCode('');
    setEmailStage('idle');
    setMsg('اتربط الإيميل. من دلوقتي تقدر تدخل بيه من أي جهاز.');
    await loadAll();
  }

  async function unlink(id: string) {
    setBusy(true);
    const r = await api(`/patient/identities/${id}`, 'DELETE');
    setBusy(false);
    if (!r.ok) {
      setMsg('مقدرناش نفصل الحساب ده. جرّب تاني.');
      return;
    }
    setMsg('اتفصل.');
    await loadAll();
  }

  async function signOutDevice(device: Device) {
    setBusy(true);
    const r = await api(`/patient/devices/${device.id}`, 'DELETE');
    setBusy(false);
    if (!r.ok) {
      setMsg('مقدرناش نخرج الجهاز. جرّب تاني.');
      return;
    }
    setMsg('الجهاز خرج. مش هيفتح الملف تاني غير بعد تأكيد جديد.');
    await loadAll();
  }

  async function signOut() {
    await api('/auth/logout', 'POST');
    setMe(null);
    setRecord(null);
    setDevices([]);
    setIdentities([]);
    setMsg('');
  }

  async function deleteAccount() {
    const r = await api('/patient/account', 'DELETE');
    if (r.ok) {
      setMe(null);
      setRecord(null);
      setMsg('اتمسح ملفك.');
      return;
    }
    setMsg('مقدرناش نمسح الملف دلوقتي. جرّب تاني.');
  }

  /**
   * «الملف الطبي»: the patient's own answers. The server checks each one against its question and answers with the file
   * as it now stands, so the form follows the stored version rather than what was typed.
   */
  async function saveMedical(values: Record<string, string>) {
    const r = await api('/patient/medical-record', 'PUT', { values });
    if (!r.ok) return serverErrorText(r.data, 'مقدرناش نحفظ الملف الطبي. جرّب تاني.');
    setMedical(r.data as MedicalRecord);
    return null;
  }

  if (checking)
    return (
      <main className="shell">
        <SiteHeader nav="none" />
        <p className="manage-message">جاري التحميل...</p>
      </main>
    );

  if (!enabled) {
    return (
      <main className="shell">
        <SiteHeader nav="none" />
        <section className="results-head page-head">
          <h1>ملفك عند ميعاد</h1>
        </section>
        <div className="empty-state">
          <h2>ملف المريض مش متاح دلوقتي</h2>
          <p>الحجز من غير ملف شغال عادي زي ما هو. جرّب تاني بعدين.</p>
          <p>
            <a className="chip" href="/">
              ارجع للرئيسية
            </a>
          </p>
        </div>
      </main>
    );
  }

  if (!me) {
    return (
      <>
        <SiteHeader nav="none" />
        <EntryScreen onOpened={() => void loadAll()} />
      </>
    );
  }

  const visits = record?.visits ?? [];
  const byFacility = visits.reduce<Record<string, Visit[]>>((groups, visit) => {
    const key = `${visit.facilityName}|${visit.clinicName}`;
    (groups[key] ??= []).push(visit);
    return groups;
  }, {});

  return (
    <main className="shell">
      <SiteHeader nav="none" />
      <section className="results-head page-head">
        <h1>ملفك عند ميعاد</h1>
        <p>
          {me.fullName} · <span dir="ltr">{phoneDisplay(me.phone)}</span>
        </p>
      </section>
      {msg && (
        <p className="manage-message" role="status">
          {msg}
        </p>
      )}

      {!record?.verified ? (
        <div className="empty-state">
          <h2>ملفك لسه ما اتفتحش</h2>
          <p>
            رقمك لسه ما اتأكدش من عيادة. أول ما تزور عيادة، الاستقبال بيطلعلك كود من ٦ أرقام أو كود (QR) من شاشة الحجز، وبكده ملفك بيتفتح.
          </p>
          <p>قبل كده مفيش حاجة بتظهر، ولا حتى ليك، لأن الملف ما بيتفتحش غير برقم متأكد.</p>
        </div>
      ) : (
        <>
          <p className="manage-message">
            {arabicDigits(record.count)} زيارة في {arabicDigits(record.clinics)} {record.clinics === 1 ? 'مكان' : 'أماكن'}
            {record.lastVisitAt ? ` · آخر زيارة ${arabicDate(record.lastVisitAt)}` : ''}
            {record.verifiedClinic ? ` · الرقم متأكد من ${record.verifiedClinic.facilityName}` : ''}
          </p>
          {visits.length === 0 && (
            <div className="empty-state">
              <h2>مفيش زيارات على الرقم ده</h2>
              <p>أول ما تحجز وتزور، الزيارة هتظهر هنا لوحدها.</p>
            </div>
          )}
          {Object.entries(byFacility).map(([key, list]) => {
            const [facilityName, clinicName] = key.split('|');
            return (
              <section key={key}>
                <h2>
                  {facilityName}
                  {clinicName && clinicName !== facilityName ? ` · ${clinicName}` : ''}
                </h2>
                <div className="results-list">
                  {list.map((visit) => (
                    <article className="result-card" key={`${visit.publicReference}-${visit.at}`}>
                      <div className="today-head">
                        <h3>
                          {visit.serviceName}
                          {visit.doctorName ? ` · د. ${doctorName(visit.doctorName)}` : ''}
                        </h3>
                        <span className={`result-type ${statusTone(visit.status)}`}>{STATUS_AR[visit.status] ?? visit.status}</span>
                      </div>
                      <p>{arabicDateTime(visit.at)}</p>
                      {visit.patientName && visit.patientName !== me.fullName && <p>الزيارة باسم: {visit.patientName}</p>}
                      <p className="result-meta">
                        {money(visit) && <span>{money(visit)}</span>}
                        <span className="ltr-inline" dir="ltr">
                          {visit.publicReference}
                        </span>
                      </p>
                      {visit.note && (
                        <div className="manage-message">
                          <strong>ملاحظة الدكتور</strong>
                          <br />
                          {visit.note.body}
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              </section>
            );
          })}
          <p className="manage-message">
            الملف بيعرض الزيارات اللي اتعملت بالرقم ده في كل العيادات. كل عيادة بتشوف زياراتها هي بس، ومحدش في عيادة بيشوف ملاحظات عيادة
            تانية.
          </p>
        </>
      )}

      {medical && (
        <section className="card panel-card" aria-label="ملفك الطبي" data-medical-section>
          <h2>ملفك الطبي</h2>
          <p className="note">اكتب هنا اللي أي دكتور محتاج يعرفه عنك قبل الزيارة. كل حقل اختياري، وتقدر ترجع تعدله أو تمسحه في أي وقت.</p>
          {!record?.verified && (
            <p className="note">الدكتور مش هيشوف الملف ده غير لما رقمك يتأكد من عيادة وإنت قدامها. قبلكده الملف محفوظ ليك إنت بس.</p>
          )}
          <MedicalRecordPanel fields={medical.fields} values={medical.values} editable onSave={saveMedical} />
        </section>
      )}

      {prescriptions.length > 0 && (
        <section className="card panel-card" aria-label="روشتاتي" data-prescriptions-section>
          <h2>روشتاتي</h2>
          <p className="note">كل الروشتات اللي اتكتبت لك على الزيارات، الجديدة والقديمة.</p>
          <ul className="rx-list">
            {prescriptions.map((rx) => (
              <li key={rx.id} className="rx-item">
                <p>
                  <strong>{arabicDateTime(rx.createdAt)}</strong>
                  {rx.doctorName ? ` · ${rx.doctorName}` : ''}
                  {rx.placeName ? ` · ${rx.placeName}` : ''}
                </p>
                {rx.diagnosis && <p>التشخيص: {rx.diagnosis}</p>}
                <ul>
                  {rx.items.map((item) => (
                    <li key={item.id}>
                      {item.name}
                      {item.dose ? ` · ${item.dose}` : ''}
                      {item.duration ? ` · ${item.duration}` : ''}
                      {item.instructions ? ` · ${item.instructions}` : ''}
                      {item.dispensed ? ' · اترف من الصيدلية' : ''}
                    </li>
                  ))}
                </ul>
                {rx.notes && <p className="note">{rx.notes}</p>}
                {rx.share && <PrescriptionShare token={rx.share.token} expiresAt={rx.share.expiresAt} />}
              </li>
            ))}
          </ul>
        </section>
      )}

      {record?.verified && (
        <section className="manage-message" aria-label="الدخول من غير العيادة">
          <h2>تدخل بيه من أي جهاز</h2>
          <p>اربط حساب جوجل أو إيميل، وبعد كده أي جهاز جديد يفتح ملفك بيهم من غير ما ترجع للعيادة.</p>
          {identities.length > 0 && (
            <ul>
              {identities.map((identity) => (
                <li key={identity.id}>
                  {identity.kind === 'GOOGLE' ? 'جوجل' : 'إيميل'}: <span dir="ltr">{identity.email}</span>{' '}
                  <button type="button" className="chip" disabled={busy} onClick={() => void unlink(identity.id)}>
                    افصل
                  </button>
                </li>
              ))}
            </ul>
          )}
          {googleClientId && <div ref={linkGoogleSlot} data-google-link />}
          {emailStage === 'idle' ? (
            <p>
              <input
                className="field-inline"
                aria-label="الإيميل"
                placeholder="إيميلك"
                dir="ltr"
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />{' '}
              <button type="button" className="chip" disabled={busy || !email.trim()} onClick={() => void startEmailLink()}>
                ابعت كود على الإيميل
              </button>
            </p>
          ) : (
            <p>
              <input
                className="field-inline"
                aria-label="كود الإيميل"
                placeholder="٦ أرقام"
                inputMode="numeric"
                dir="ltr"
                value={emailCode}
                onChange={(e) => setEmailCode(e.target.value)}
              />{' '}
              <button type="button" className="chip" disabled={busy} onClick={() => void confirmEmailLink()}>
                أكّد الإيميل
              </button>
            </p>
          )}
        </section>
      )}

      <section className="manage-message" aria-label="الأجهزة اللي فاتحة الملف">
        <h2>الأجهزة اللي فاتحة ملفك</h2>
        {devices.length === 0 ? (
          <p>مفيش أجهزة مسجلة.</p>
        ) : (
          <ul>
            {devices.map((device) => (
              <li key={device.id}>
                {device.labelAr}
                {device.current ? ' — الجهاز ده' : ''} · {VIA_AR[device.verifiedVia] ?? device.verifiedVia} · آخر استخدام{' '}
                {arabicDateTime(device.lastSeenAt)}{' '}
                {!device.current && (
                  <button
                    type="button"
                    className="chip"
                    disabled={busy}
                    onClick={() =>
                      confirm({
                        title: `نخرج ${device.labelAr}؟`,
                        description: 'الجهاز ده هيطلب تأكيد تاني في المرة الجاية.',
                        confirmLabel: 'أيوة، اخرج',
                        cancelLabel: 'سيبها',
                        danger: true,
                        onConfirm: () => signOutDevice(device),
                      })
                    }
                  >
                    اخرج الجهاز ده
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="note">الجهاز اللي بتخرجه بيطلب تأكيد تاني في المرة الجاية، زي جهاز جديد.</p>
      </section>

      <div className="chips" role="group" aria-label="إدارة الملف">
        <button type="button" className="chip" onClick={() => void signOut()}>
          خروج
        </button>
        <button
          type="button"
          className="chip"
          onClick={() =>
            confirm({
              title: 'تمسح ملفك؟',
              description: 'هتخرج ومش هتقدر تدخل تاني، وزياراتك بتفضل في العيادات زي ما هي.',
              confirmLabel: 'أيوة، امسح',
              cancelLabel: 'سيبها',
              danger: true,
              onConfirm: deleteAccount,
            })
          }
        >
          امسح ملفي
        </button>
      </div>
      {dialog}
    </main>
  );
}
