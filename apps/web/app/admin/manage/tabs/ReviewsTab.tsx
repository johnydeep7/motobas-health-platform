'use client';

import { useCallback, useEffect, useState } from 'react';
import { ReasonBtn, errOf, api } from '../shared';
import { doctorName } from '../../../_lib/names';
import type { Json } from '../types';

type AdminReview = {
  id: string;
  rating: number;
  comment: string | null;
  patientLabel: string;
  createdAt: string;
  replyText: string | null;
  repliedAt: string | null;
  hiddenAt: string | null;
  hiddenReason: string | null;
  doctor: { id: string; fullName: string } | null;
  booking: {
    publicReference: string;
    branchService: { medicalService: { nameAr: string }; branch: { name: string; organization: { id: string; name: string } } };
  };
};

const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(Math.max(0, 5 - n));
const date = (iso: string) =>
  new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));

/**
 * «تقييمات المرضى» in the control panel: every review on the platform, what it says, and the one action that matters
 * here - taking one down when it breaks the rules, with the reason kept and the audit log written. A hidden review is
 * listed too, marked, so putting it back is a button rather than a lost record.
 */
export function ReviewsTab({ setMsg }: { setMsg: (m: string) => void }) {
  const [items, setItems] = useState<AdminReview[]>([]);
  const [status, setStatus] = useState<'all' | 'visible' | 'hidden'>('all');
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const r = await api(`/manage/reviews?status=${status}`);
    if (r.ok) {
      setItems(r.data as AdminReview[]);
      setErr('');
    } else setErr(r.status === 401 ? 'الجلسة انتهت. حدّث الصفحة وسجّل الدخول تاني.' : `تعذّر تحميل التقييمات (${r.status}).`);
    setLoading(false);
  }, [status]);
  useEffect(() => {
    void load();
  }, [load]);

  async function hide(id: string, reason: string): Promise<string> {
    const r = await api(`/manage/reviews/${id}/hide`, 'POST', { reason });
    if (!r.ok) return errOf(r.data as Json);
    setMsg('اتشال التقييم من صفحة الدكتور وصفحة العيادة ومن المتوسط.');
    void load();
    return '';
  }
  async function unhide(id: string): Promise<string> {
    const r = await api(`/manage/reviews/${id}/unhide`, 'POST', {});
    if (!r.ok) return errOf(r.data as Json);
    setMsg('رجع التقييم زي ما كان.');
    void load();
    return '';
  }

  return (
    <>
      <h2>تقييمات المرضى ({items.length})</h2>
      <p className="security-note">
        التقييم بيكتبه المريض بعد الزيارة من صفحة متابعة حجزه. الاسم اللي بيظهر جزء من اسمه الأول، مش الاسم الكامل ولا رقمه. «إخفاء» بيشيل
        التقييم من صفحة الدكتور والعيادة ومن المتوسط، والسبب بيتسجل في سجل الإدارة، والصف نفسه بيفضل عشان ترجّعه لو غلطت.
      </p>
      <div className="inline-actions">
        <select aria-label="الحالة" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
          <option value="all">الكل</option>
          <option value="visible">ظاهرة</option>
          <option value="hidden">مخفية</option>
        </select>
        <button type="button" onClick={() => void load()}>
          تحديث
        </button>
      </div>
      {err && (
        <p className="manage-message" role="alert">
          {err}
        </p>
      )}
      {loading && <p className="note">جاري التحميل...</p>}
      {!loading && items.length === 0 && <p className="note">مفيش تقييمات في القسم ده.</p>}
      <div className="results-list">
        {items.map((r) => (
          <article className="result-card" key={r.id}>
            <h2>
              {stars(r.rating)}{' '}
              <span className="result-type">
                {r.patientLabel}
                {r.hiddenAt ? ' · مخفي' : ''}
              </span>
            </h2>
            {r.comment && <p>{r.comment}</p>}
            <p className="note">
              {r.doctor ? `د. ${doctorName(r.doctor.fullName)}` : 'من غير دكتور'} · {r.booking.branchService.branch.organization.name} -{' '}
              {r.booking.branchService.branch.name} · {r.booking.branchService.medicalService.nameAr} · حجز {r.booking.publicReference} ·{' '}
              {date(r.createdAt)}
            </p>
            {r.replyText && (
              <p className="note">
                <strong>رد الدكتور:</strong> {r.replyText}
              </p>
            )}
            {r.hiddenAt && (
              <p className="note">
                <strong>مخفي بسبب:</strong> {r.hiddenReason ?? '—'} · {date(r.hiddenAt)}
              </p>
            )}
            <div className="result-meta">
              {r.hiddenAt ? (
                <button type="button" onClick={() => void unhide(r.id)}>
                  إرجاع التقييم
                </button>
              ) : (
                <ReasonBtn label="إخفاء التقييم" danger onRun={(reason) => hide(r.id, reason)} />
              )}
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
