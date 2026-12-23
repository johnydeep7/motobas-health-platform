'use client';

import { useCallback, useEffect, useState } from 'react';
import { DeleteBtn, ReasonBtn, errOf } from '../shared';
import { api } from '../shared';
import type { Json } from '../types';

/**
 * «حساب المريض»: every account a patient opened for themselves, and the owner's control over it.
 *
 * The panel reads no visit and no note — a record belongs to the patient, and the owner manages the account, not the
 * medical content behind it. What it does show is the fact the whole feature hangs on: whether the number is confirmed,
 * by which clinic, and when. He can confirm a number himself for somebody he knows, take a confirmation back when a
 * desk confirmed the wrong person, and delete an account that should not exist.
 */
type AccountRow = {
  id: string;
  fullName: string;
  phoneMasked: string;
  phoneTail: string;
  verified: boolean;
  verifiedAt: string | null;
  verifiedBy: string | null;
  verifiedFacility: string | null;
  visits: number;
  accountStatus: string;
  createdAt: string;
};

const when = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)) : '';

export function PatientsTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [items, setItems] = useState<AccountRow[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const load = useCallback(
    async (query: string) => {
      setLoading(true);
      const r = await api(`/manage/patient-accounts${query ? `?q=${encodeURIComponent(query)}` : ''}`);
      setLoading(false);
      const rows = (r.data as { accounts?: AccountRow[] }).accounts;
      if (r.ok) setItems(Array.isArray(rows) ? rows : []);
      else setMsg(errOf(r.data as Json));
    },
    [setMsg],
  );
  useEffect(() => {
    void load('');
  }, [load]);

  return (
    <>
      <h2>حسابات المرضى ({items.length})</h2>
      <p className="manage-message">
        الحساب اختياري: المريض بيعمله برقمه، والعيادة بتأكد الرقم وهو قدامها أول زيارة. قبل التأكيد الملف فاضي تمامًا. كل عيادة بتشوف
        زياراتها هي بس، والملف بيجمع كل الزيارات للمريض نفسه. هنا بتشوف الحساب وتتحكم فيه، ومش بتشوف زيارات ولا ملاحظات.
      </p>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 8 }}>
        <input
          aria-label="بحث في حسابات المرضى"
          placeholder="ابحث بالاسم أو الرقم"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={{ padding: 6 }}
        />
        <button type="button" onClick={() => void load(q.trim())}>
          بحث
        </button>
      </div>
      {loading && <p className="manage-message">جاري التحميل...</p>}
      {!loading && items.length === 0 && <p className="manage-message">مفيش حسابات مرضى لحد دلوقتي.</p>}
      <div className="results-list">
        {items.map((a) => (
          <article className="result-card" key={a.id}>
            <h2>
              {a.fullName} <span className="result-type">{a.verified ? 'الرقم متأكد' : 'مستني تأكيد العيادة'}</span>
            </h2>
            <p dir="ltr" style={{ textAlign: 'right' }}>
              {a.phoneMasked}
            </p>
            <p>
              {a.verified
                ? `اتأكد ${when(a.verifiedAt)}${a.verifiedBy ? ` · ${a.verifiedBy}` : ''}${a.verifiedFacility ? ` (${a.verifiedFacility})` : ''}`
                : 'لسه ما اتأكدش من أي عيادة، فملفه فاضي.'}
            </p>
            <p>
              عدد الزيارات على الرقم: {a.visits} · اتفتح الحساب {when(a.createdAt)} · حالة الحساب:{' '}
              {a.accountStatus === 'ACTIVE' ? 'نشط' : a.accountStatus}
            </p>
            <div className="user-actions">
              {!a.verified && (
                <button
                  type="button"
                  onClick={async () => {
                    if (!window.confirm(`تأكيد رقم ${a.fullName} بنفسك؟ ده بيفتح ملفه بالكامل.`)) return;
                    const r = await api(`/manage/patient-accounts/${a.id}/verify`, 'POST');
                    setMsg(r.ok ? 'اتأكد الرقم.' : errOf(r.data as Json));
                    void load(q.trim());
                  }}
                >
                  تأكيد الرقم
                </button>
              )}
              {a.verified && (
                <ReasonBtn
                  label="إلغاء التأكيد"
                  danger
                  onRun={async (reason) => {
                    const r = await api(`/manage/patient-accounts/${a.id}/unverify`, 'POST', { reason });
                    if (!r.ok) return errOf(r.data as Json);
                    setMsg('اتلغى التأكيد، والملف رجع فاضي.');
                    void load(q.trim());
                    return '';
                  }}
                />
              )}
              <ReasonBtn
                label="كلمة مرور مؤقتة"
                onRun={async (reason) => {
                  const r = await api(`/manage/patient-accounts/${a.id}/reset-password`, 'POST', { reason });
                  if (!r.ok) return errOf(r.data as Json);
                  const password = (r.data as { password?: string }).password ?? '';
                  setMsg(`كلمة مرور مؤقتة لـ ${a.fullName}: ${password} — مش هتظهر تاني، والمريض لازم يغيّرها أول دخول.`);
                  void load(q.trim());
                  return '';
                }}
              />
              <DeleteBtn
                name={a.fullName}
                accepts={[a.fullName]}
                onDelete={async (reason) => {
                  const r = await api(`/manage/patient-accounts/${a.id}`, 'DELETE', { reason });
                  if (!r.ok) return errOf(r.data as Json);
                  setMsg('اتمسح الحساب. الزيارات فضلت في العيادات.');
                  void load(q.trim());
                  return '';
                }}
              />
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
