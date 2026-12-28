'use client';

import { useCallback, useEffect, useState } from 'react';
import { arabicDateTime, arabicDigits, figure } from '../_lib/digits';
import { RATING_SCALE, ratingFigure, stars } from '../_lib/ratings';
import { doctorName } from '../_lib/names';

type Review = {
  id: string;
  rating: number;
  comment: string | null;
  patientLabel: string;
  createdAt: string;
  replyText: string | null;
  repliedAt: string | null;
  doctor: { id: string; fullName: string } | null;
  booking: { branchService: { medicalService: { nameAr: string }; branch: { name: string } } };
};
type DoctorSummary = { id: string | null; fullName: string; count: number; average: number | null };
type Data = { count: number; average: number | null; items: Review[]; doctors: DoctorSummary[] };

type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: unknown }>;

/**
 * «تقييمات المرضى» on the clinic's own screen: what patients said about its visits, the average, and the same average
 * for each doctor. Read-only - the reply belongs to the doctor who saw the patient - and it carries no patient name or
 * phone, only the first name and a letter the review was stored with.
 */
export default function ClinicReviewsPanel({ call, organizationId }: { call: Call; organizationId: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [msg, setMsg] = useState('');

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const r = await call(`/organizations/${organizationId}/reviews`, 'GET', undefined, signal);
      if (signal?.aborted) return;
      if (r.ok) {
        setData(r.data as Data);
        setMsg('');
      } else setMsg('مقدرناش نحمّل تقييمات المرضى. جرّب تحديث الصفحة.');
    },
    [call, organizationId],
  );

  // The panel is dropped as the desk moves between sections: its read goes with it.
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  if (msg) return <p className="manage-message">{msg}</p>;
  if (!data) return <p className="manage-message">جاري تحميل التقييمات...</p>;

  if (!data.count) {
    return (
      <section className="card panel-card">
        <h2>تقييمات المرضى</h2>
        <p>لسه مفيش تقييمات. المريض بيقيّم بعد الزيارة من صفحة متابعة حجزه، والتقييم بيظهر هنا وفي صفحة الدكتور.</p>
      </section>
    );
  }

  return (
    <>
      <section className="card panel-card">
        <h2>تقييمات المرضى</h2>
        <ul className="stat-strip">
          <li className="stat-tile">
            <strong className="stat-figure">{figure(data.count)}</strong>
            <span>تقييم</span>
          </li>
          <li className="stat-tile">
            <strong className="stat-figure">{ratingFigure(data.average)}</strong>
            <span className="stat-stars" aria-hidden="true">
              {stars(Math.round(data.average ?? 0))}
            </span>
            <span>المتوسط من {RATING_SCALE} نجوم</span>
          </li>
        </ul>
        {data.doctors.length > 0 && (
          <>
            <h3>لكل دكتور</h3>
            <div className="results-list">
              {data.doctors.map((d) => (
                <div className="member-card" key={d.id ?? 'none'}>
                  <div className="member-top">
                    <strong>{d.fullName}</strong>
                    <span className="member-tag">
                      {stars(Math.round(d.average ?? 0))} · {ratingFigure(d.average)} من {RATING_SCALE}
                    </span>
                  </div>
                  <p className="note">{arabicDigits(d.count)} تقييم</p>
                </div>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="card panel-card">
        <h3>آخر التقييمات</h3>
        <div className="results-list">
          {data.items.map((r) => (
            <article className="member-card" key={r.id}>
              <div className="member-top">
                <strong>{stars(r.rating)}</strong>
                <span className="member-tag">{r.patientLabel}</span>
              </div>
              {r.comment && <p>{r.comment}</p>}
              <p className="note">
                {r.doctor ? `د. ${doctorName(r.doctor.fullName)}` : 'من غير دكتور'} · {r.booking.branchService.medicalService.nameAr} ·{' '}
                {r.booking.branchService.branch.name} · {arabicDateTime(r.createdAt)}
              </p>
              {r.replyText ? (
                <p className="note">
                  <strong>رد الدكتور:</strong> {r.replyText}
                  {r.repliedAt ? ` · ${arabicDateTime(r.repliedAt)}` : ''}
                </p>
              ) : (
                <p className="note">لسه الدكتور ما ردّش.</p>
              )}
            </article>
          ))}
        </div>
        <p className="note">التقييم بيتفتح للمريض بعد الزيارة بس، واسمه بيتخزن بحرف من اسمه الأول مش الاسم الكامل.</p>
      </section>
    </>
  );
}
