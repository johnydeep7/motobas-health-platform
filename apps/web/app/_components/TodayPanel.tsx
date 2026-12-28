'use client';

import { useCallback, useEffect, useState } from 'react';
import { serverErrorText } from '../_lib/server-error';
import { phoneDisplay, phoneIsMobile, phoneTel, whatsappTo } from '../_lib/clinic';
import { renderWhatsappMessage, WHATSAPP_TEMPLATE_DEFAULTS } from '@motobas/contracts';
import type { WhatsappTemplates } from '../_lib/whatsapp-client';
import { BOOKING_STATUS_AR } from '../_lib/labels';
import { relativeDayLabel } from '../_lib/cairo';
import DateField from './DateField';
import QRCode from 'qrcode';
import { doctorName } from '../_lib/names';
import VisitFollowUpControl from './VisitFollowUpControl';
import VisitAttachmentsPanel from './VisitAttachmentsPanel';
import { useConfirm } from '../_lib/use-confirm';

/**
 * «شاشة اليوم»: the first thing reception sees when the panel opens.
 *
 * One day at a time, the next patient on top, and one tap for each thing the desk actually does: the patient arrived,
 * the patient did not come, call them, or send the WhatsApp reminder from the clinic's own phone. Nothing new is stored
 * here: the day comes from the same endpoint the reports use, and every action is the same booking action the list
 * already had. A request waiting for a time is confirmed here too, because that is the day's own work: sending the
 * desk to another screen for it is how a pending request sits unconfirmed.
 */
type DayBooking = {
  id: string;
  publicReference: string;
  patientNameSnapshot: string;
  patientPhoneSnapshot: string;
  status: string;
  mode: string;
  preferredStartAt: string | null;
  confirmedStartAt: string | null;
  branchServiceId: string;
  service: string;
  doctor: string | null;
  /** «حساب المريض»: whether this number has an account, and whether a clinic has confirmed it. */
  account?: { exists: boolean; verified: boolean };
  /** «تاريخ الميلاد» و«النوع» as the desk wrote them: YYYY-MM-DD, or null when nobody wrote them yet. */
  birthDate?: string | null;
  gender?: string | null;
  /**
   * «كود واتساب»: whether this booking still waits for the code the patient sends to the clinic's WhatsApp. Absent while
   * the owner's switch is closed, which is why no code column appears on a clinic that never opened the feature.
   */
  code?: { required: boolean; status?: 'PENDING' | 'VERIFIED' | 'REJECTED' | 'EXPIRED'; expiresAt?: string; attemptsLeft?: number } | null;
};
type DayReport = {
  date?: string;
  totals?: { bookings?: number; activeBookings?: number; distinctPatients?: number; byStatus?: Record<string, number> };
  bookings?: DayBooking[];
};
type Slot = {
  id: string;
  startsAt: string;
  capacity: number;
  bookedCount: number;
  status: string;
  heldUntil?: string | null;
  holdBookingId?: string | null;
};

type Call = (
  path: string,
  method?: string,
  body?: unknown,
  signal?: AbortSignal,
) => Promise<{ ok: boolean; status: number; data: Record<string, unknown> }>;

const timeOnly = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' });
const dayKey = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(d);
const dayLabel = (key: string, offset: number) => relativeDayLabel(key, offset);

export default function TodayPanel({
  call,
  organizationId,
  branchId,
  clinicName,
  clinicPhone = null,
  whatsapp = WHATSAPP_TEMPLATE_DEFAULTS,
  canConfirm = false,
  factsOpen = false,
  followUpsOpen = false,
  attachmentsOpen = false,
  patientCodesOpen = false,
  onChanged,
}: {
  call: Call;
  organizationId: string;
  branchId: string;
  clinicName: string;
  /** «واتساب»: the clinic's own phone, printed in the message when the patient needs to call back. */
  clinicPhone?: string | null;
  /** «واتساب»: the four messages the panel writes. The shipped ones show until the read lands. */
  whatsapp?: WhatsappTemplates;
  /** Confirming a request is a desk action: owner, manager and reception hold it, a doctor does not. */
  canConfirm?: boolean;
  /**
   * «تاريخ الميلاد» و«النوع» open only when the platform opened `VISIT_BIRTH_FACTS`.
   *
   * The server refuses the write either way; this keeps the desk from being offered a field whose save will fail, the
   * same way the public booking page hides it.
   */
  factsOpen?: boolean;
  /** «تذكير المتابعة»: whether the platform's switch is open. The clinic's own switch is the server's answer. */
  followUpsOpen?: boolean;
  /**
   * «مرفقات الزيارة»: whether the platform's switch is open. The clinic's own switch is decided by the server when the
   * panel asks for the visit's files, so a clinic that has not been opened sees one clear line instead of a button that
   * would fail.
   */
  attachmentsOpen?: boolean;
  /**
   * «كود للمريض» opens only when the platform opened `PATIENT_ACCOUNT`. The server refuses the call either way, and a
   * button that can only fail is worse than no button: the desk presses it all day.
   */
  patientCodesOpen?: boolean;
  /** The list behind the day screen reloads from the same event, so both views agree after an action. */
  onChanged?: () => void;
}) {
  const [offset, setOffset] = useState(0);
  const [days] = useState(() => {
    const today = new Date();
    return [-1, 0, 1, 2, 3, 4, 5].map((n) => {
      const d = new Date(today.getTime() + n * 86_400_000);
      return { key: dayKey(d), offset: n };
    });
  });
  const [report, setReport] = useState<DayReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [busyId, setBusyId] = useState('');

  /** «تذكير المتابعة»: the visit whose reminder is open under the list, and nothing else. */
  const [followUpFor, setFollowUpFor] = useState('');

  const { confirm, dialog } = useConfirm();

  /** «مرفقات الزيارة»: the visit whose files are open under the list, and nothing else. */
  const [attachFor, setAttachFor] = useState('');
  const [picker, setPicker] = useState<{ booking: DayBooking; date: string; slots: Slot[]; loading: boolean } | null>(null);
  // out or written down: the server keeps only its hash.
  // The six digits reception shows for the booking in front of it, and the QR the patient can scan instead of typing.
  // It is the only way a number is opened for the first time, and it shows the patient's name, the digits and nothing else.
  const [patientCode, setPatientCode] = useState<{ name: string; code: string; expiresAt: string; qr: string } | null>(null);
  // «كود واتساب»: what the desk typed on each row, before it is checked. Nothing is sent until the row's own button.
  const [codeDigits, setCodeDigits] = useState<Record<string, string>>({});

  const selected = days.find((d) => d.offset === offset) ?? days[1];

  const load = useCallback(
    async (date: string, signal?: AbortSignal) => {
      setLoading(true);
      try {
        const r = await call(`/bookings/organizations/${organizationId}/branches/${branchId}/day?date=${date}`, 'GET', undefined, signal);
        if (signal?.aborted) return;
        if (r.ok) setReport(r.data as unknown as DayReport);
        else {
          setReport(null);
          setMsg('مقدرناش نحمّل حجوزات اليوم.');
        }
      } catch {
        // A request that never reached the server (offline, a dropped connection) is the same answer as one that came
        // back refused: the day is unknown, and a day that looks free is worse than a day that says it could not load.
        setReport(null);
        setMsg('مقدرناش نحمّل حجوزات اليوم.');
      } finally {
        setLoading(false);
      }
    },
    [branchId, call, organizationId],
  );

  // The desk leaves this panel for another all day: the day it was reading is not worth an answer once it is gone.
  useEffect(() => {
    const controller = new AbortController();
    void load(selected.key, controller.signal);
    return () => controller.abort();
  }, [load, selected.key]);

  const act = async (b: DayBooking, action: 'check-in' | 'no-show' | 'complete') => {
    setBusyId(b.id);
    setMsg('');
    const r = await call(`/bookings/organizations/${organizationId}/branches/${branchId}/${b.id}/${action}`, 'POST');
    setBusyId('');
    if (!r.ok) {
      // The desk is told which rule it just hit, not only that the tap did nothing: the server refuses a no-show more
      // than an hour before the appointment, and refuses either action on a booking that is no longer confirmed.
      const startsAt = b.confirmedStartAt ? new Date(b.confirmedStartAt).getTime() : null;
      const tooEarly = startsAt !== null && startsAt > Date.now() + 3_600_000;
      if (action === 'check-in') setMsg('مينفعش تسجل الوصول للحجز ده؛ الحجز مش مؤكد.');
      else if (action === 'complete')
        setMsg(tooEarly ? 'مينفعش تنهي الزيارة قبل ميعادها بأكتر من ساعة.' : 'مينفعش تنهي الزيارة دي؛ لازم تكون مؤكدة أو المريض يكون وصل.');
      else setMsg(tooEarly ? 'مينفعش تسجل الغياب قبل ميعاد الحجز بأكتر من ساعة.' : 'مينفعش تسجل الغياب للحجز ده؛ الحجز مش مؤكد.');
      return;
    }
    setMsg(
      action === 'check-in'
        ? `اتسجل وصول ${b.patientNameSnapshot}.`
        : action === 'complete'
          ? `اتسجلت زيارة ${b.patientNameSnapshot} خلصت.`
          : `اتسجل إن ${b.patientNameSnapshot} ماحضرش.`,
    );
    await load(selected.key);
    onChanged?.();
  };

  /** The day a request asked for, so the times offered are the times the patient asked about. */
  const askedDay = (b: DayBooking) => (b.preferredStartAt ? dayKey(new Date(b.preferredStartAt)) : selected.key);

  const openPicker = async (b: DayBooking, date: string) => {
    setMsg('');
    if (!date) {
      setPicker({ booking: b, date: '', slots: [], loading: false });
      return;
    }
    setPicker({ booking: b, date, slots: [], loading: true });
    const r = await call(
      `/organizations/${organizationId}/branches/${branchId}/services/${b.branchServiceId}/schedule/slots?from=${date}&to=${date}`,
    );
    // A time kept for the person at the front of that day's waiting list is not free for anyone else, but it is free for
    // the booking it is kept for: this is the screen that confirms them into it.
    const items = r.ok
      ? (r.data as unknown as Slot[]).filter(
          (s) =>
            s.status === 'OPEN' &&
            new Date(s.startsAt) > new Date() &&
            (s.bookedCount < s.capacity || (!!s.holdBookingId && s.holdBookingId === b.id)),
        )
      : [];
    setPicker({ booking: b, date, slots: items, loading: false });
    if (!r.ok) setMsg('مقدرناش نحمّل مواعيد الخدمة.');
  };

  const confirmBooking = async (b: DayBooking, slotId: string) => {
    setBusyId(b.id);
    setMsg('');
    const r = await call(`/bookings/organizations/${organizationId}/branches/${branchId}/${b.id}/confirm`, 'POST', { slotId });
    setBusyId('');
    if (!r.ok) {
      setMsg(r.status === 409 ? 'الميعاد ده مبقاش متاح. اختار ميعاد تاني.' : 'مينفعش تأكد الحجز ده.');
      return;
    }
    setPicker(null);
    setMsg(`اتأكد حجز ${b.patientNameSnapshot}.`);
    await load(selected.key);
    onChanged?.();
  };

  /**
   * «واتساب»: the words the desk sends, from the panel's templates rather than typed into this file.
   *
   * The confirmation and the reminder are one tap each: WhatsApp opens on the clinic's own phone with the message
   * written, and the desk presses send. Nothing is sent by the platform, so there is no account, no credit and no
   * message that can arrive from a number the patient does not know.
   */
  const messageFor = (b: DayBooking, key: 'deskConfirm' | 'deskReminder') => {
    const when = b.confirmedStartAt
      ? `${dayLabel(selected.key, offset)} · ${timeOnly.format(new Date(b.confirmedStartAt))}`
      : b.preferredStartAt
        ? timeOnly.format(new Date(b.preferredStartAt))
        : '';
    return renderWhatsappMessage(whatsapp[key], {
      clinic: clinicName,
      name: b.patientNameSnapshot,
      reference: b.publicReference,
      when,
      service: b.service ?? '',
      phone: clinicPhone ? phoneDisplay(clinicPhone) : '',
    });
  };
  const reminder = (b: DayBooking) => messageFor(b, 'deskReminder');
  const confirmation = (b: DayBooking) => messageFor(b, 'deskConfirm');

  /**
   * «حساب المريض»: the desk confirms that the number on this visit belongs to the person in front of it. The visit is
   * the proof: the server reads the number off this booking, so a confirmation cannot land on somebody else by a typo.
   */
  const verifyAccount = async (b: DayBooking) => {
    setBusyId(b.id);
    setMsg('');
    const r = await call(`/organizations/${organizationId}/branches/${branchId}/patient-account/verify`, 'POST', { bookingId: b.id });
    setBusyId('');
    if (!r.ok) {
      setMsg(
        r.status === 404 ? 'الرقم ده مفيش عليه حساب مريض. لو المريض عمل حساب، اتأكد إنه كتب نفس الرقم.' : 'مقدرناش نأكد الحساب دلوقتي.',
      );
      return;
    }
    setMsg(`اتأكد حساب ${b.patientNameSnapshot}. هتلاقي كل زياراته في ملفه.`);
    await load(selected.key);
    onChanged?.();
  };

  /**
   * «كود للمريض»: six digits for the booking in front of the desk, or a QR the patient scans. Reception confirms the
   * person it can see, and the number comes off that booking, never off something typed. No note is shown here — the
   * desk needs to know who is standing there, not what the doctor wrote.
   */
  const issuePatientCode = async (b: DayBooking) => {
    setBusyId(b.id);
    setMsg('');
    setPatientCode(null);
    const r = await call(`/organizations/${organizationId}/branches/${branchId}/patient-code`, 'POST', { bookingId: b.id });
    setBusyId('');
    if (!r.ok) {
      // A refused code is either a closed feature or a booking that cannot take one; neither is worth a retry.
      setMsg(
        r.status === 403 || r.status === 404
          ? 'ميزة «كود المريض» مقفولة دلوقتي. مش محتاج تجرّب تاني — كلّم إدارة ميعاد لو محتاجها.'
          : 'مقدرناش نطلع الكود للحجز ده. لو الحجز مش مؤكد، أكّده الأول وجرّب.',
      );
      return;
    }
    const data = r.data as { code?: string; expiresAt?: string; qrPayload?: string; patientName?: string };
    // A QR is a convenience: if the browser cannot draw one, the six digits are still the way in.
    const qr = await QRCode.toDataURL(data.qrPayload ?? '', { margin: 1, width: 220 }).catch(() => '');
    setPatientCode({
      name: data.patientName ?? b.patientNameSnapshot,
      code: data.code ?? '',
      expiresAt: data.expiresAt ?? '',
      qr,
    });
    setMsg('الكود جاهز. المريض يكتبه في «ملفك عند ميعاد» أو يمسح الـ QR.');
    await load(selected.key);
    onChanged?.();
  };

  /**
   * «تاريخ الميلاد» و«النوع» written on the visit in front of the desk: two fields on the row, no extra screen, and the
   * save happens on the change itself. Nothing here blocks a booking - the desk is asked quietly, and a visit that
   * carries neither still goes through and counts as «غير محدد» in the clinic's reports.
   */
  const saveFacts = async (b: DayBooking, patch: { birthDate?: string; gender?: string }) => {
    setBusyId(b.id);
    setMsg('');
    const r = await call(`/organizations/${organizationId}/branches/${branchId}/${b.id}/patient-details`, 'PATCH', patch);
    setBusyId('');
    if (!r.ok) {
      setMsg(serverErrorText(r.data, 'مقدرناش نحفظ البيانات دي. جرّب تاني.'));
      return;
    }
    await load(selected.key);
    onChanged?.();
  };

  /**
   * «كود واتساب»: the desk types the six digits the patient sent to the clinic's WhatsApp. Typing them is the proof that
   * the message really arrived from the patient's own number, so the code is never shown to the desk.
   */
  const verifyCode = async (b: DayBooking) => {
    const digits = (codeDigits[b.id] ?? '').replace(/\D/g, '');
    if (digits.length !== 6) {
      setMsg('اكتب الكود ٦ أرقام زي ما وصل على واتساب العيادة.');
      return;
    }
    setBusyId(b.id);
    setMsg('');
    const r = await call(`/bookings/organizations/${organizationId}/branches/${branchId}/${b.id}/verify-code`, 'POST', { code: digits });
    setBusyId('');
    if (!r.ok) {
      const body = r.data as { message?: unknown } | null;
      const message = Array.isArray(body?.message) ? body?.message[0] : body?.message;
      setMsg(typeof message === 'string' && message ? message : 'الكود مش صح. اتأكد من الرسالة وجرب تاني.');
      return;
    }
    setMsg(`اتأكد كود ${b.patientNameSnapshot}. الحجز بقى موثّق برقم المريض.`);
    setCodeDigits((current) => ({ ...current, [b.id]: '' }));
    await load(selected.key);
    onChanged?.();
  };

  /** «مفيش رسالة»: the booking is cancelled the way any other cancellation is, and the slot goes back to the day. */
  const rejectCode = async (b: DayBooking) => {
    const reason = window.prompt(
      `رفض كود ${b.patientNameSnapshot} وإلغاء الحجز؟ اكتب السبب لو حابب (اختياري)، بيتسجل في سجل المراجعة.`,
      '',
    );
    if (reason === null) return;
    setBusyId(b.id);
    setMsg('');
    const r = await call(`/bookings/organizations/${organizationId}/branches/${branchId}/${b.id}/reject-code`, 'POST', { reason });
    setBusyId('');
    if (!r.ok) {
      setMsg('مقدرناش نرفض الحجز دلوقتي. جرّب تاني أو الغيه من «الحجوزات».');
      return;
    }
    setMsg(`اتلغى حجز ${b.patientNameSnapshot} واتسجل إن الكود ما وصلش.`);
    await load(selected.key);
    onChanged?.();
  };

  /** The two facts, on every row of the day, because the patient is standing there right now and not later. */
  const patientFacts = (b: DayBooking) => {
    if (!factsOpen) return null;
    return (
      <span className="today-facts">
        <label>
          <span>تاريخ الميلاد</span>
          <input
            type="date"
            value={b.birthDate ?? ''}
            max={dayKey(new Date())}
            disabled={busyId === b.id}
            onChange={(e) => void saveFacts(b, { birthDate: e.target.value })}
          />
        </label>
        <label>
          <span>النوع</span>
          <select value={b.gender ?? ''} disabled={busyId === b.id} onChange={(e) => void saveFacts(b, { gender: e.target.value })}>
            <option value="">غير محدد</option>
            <option value="FEMALE">أنثى</option>
            <option value="MALE">ذكر</option>
          </select>
        </label>
        {!b.gender && <span className="chip soft">النوع ناقص</span>}
      </span>
    );
  };

  const day = report?.bookings ?? [];
  const byStatus = report?.totals?.byStatus ?? {};
  const now = Date.now();
  const next =
    offset === 0
      ? day.find((b) => b.status === 'CONFIRMED' && b.confirmedStartAt && new Date(b.confirmedStartAt).getTime() >= now - 30 * 60_000)
      : undefined;
  // The next patient is the card on top, so the list below carries everybody else: no booking appears twice.
  const rows = next ? day.filter((b) => b.id !== next.id) : day;
  /**
   * «أكواد التحقق»: the bookings on this day whose code has not been confirmed yet. It sits above the list because it is
   * the desk's work at the moment the patient walks in, not a report to read later.
   */
  const awaitingCode = day.filter(
    (b) =>
      b.code?.required &&
      (b.code.status === 'PENDING' || b.code.status === 'EXPIRED') &&
      ['PENDING', 'CONFIRMED', 'CHECKED_IN'].includes(b.status),
  );
  // The day's own actions, drawn once and used by the next-patient card and by every row.
  const actions = (b: DayBooking, primary: boolean) => (
    <div className="result-meta">
      {canConfirm && b.status === 'PENDING' && (
        <button type="button" disabled={busyId === b.id} onClick={() => void openPicker(b, askedDay(b))}>
          تأكيد
        </button>
      )}
      {(primary || b.status === 'CONFIRMED') && (
        <button type="button" disabled={busyId === b.id} onClick={() => void act(b, 'check-in')}>
          وصل
        </button>
      )}
      {(b.status === 'CONFIRMED' || b.status === 'CHECKED_IN') && (
        <button
          type="button"
          disabled={busyId === b.id}
          onClick={() =>
            confirm({
              title: `تأكيد إن زيارة ${b.patientNameSnapshot} خلصت؟`,
              description: 'الزيارة هتتقفل وتنزل في تقارير العيادة، ومش هترجع مفتوحة تاني.',
              confirmLabel: 'أيوة، خلصت',
              cancelLabel: 'سيبها',
              onConfirm: () => act(b, 'complete'),
            })
          }
        >
          تمت الزيارة
        </button>
      )}
      {(b.status === 'CONFIRMED' || b.status === 'CHECKED_IN') && (
        <button
          type="button"
          disabled={busyId === b.id}
          onClick={() =>
            confirm({
              title: `تسجيل إن ${b.patientNameSnapshot} ماحضرش؟`,
              description: 'الحجز هيتسجل غياب، ودوره هيمشي للي بعده.',
              confirmLabel: 'أيوة، ماحضرش',
              cancelLabel: 'سيبها',
              danger: true,
              onConfirm: () => act(b, 'no-show'),
            })
          }
        >
          لم يحضر
        </button>
      )}
      <a className="chip" href={phoneTel(b.patientPhoneSnapshot)}>
        اتصل
      </a>
      {/* «ابعت تأكيد واتساب»: the confirmation a patient is waiting for, written and ready to send. It sits on a
          booking that is actually confirmed, so the desk never confirms a request by WhatsApp before confirming it. */}
      {phoneIsMobile(b.patientPhoneSnapshot) && b.status === 'CONFIRMED' && (
        <a
          className="chip"
          href={whatsappTo(b.patientPhoneSnapshot, confirmation(b))}
          target="_blank"
          rel="noopener noreferrer"
          data-wa-confirm
        >
          ابعت تأكيد واتساب
        </a>
      )}
      {phoneIsMobile(b.patientPhoneSnapshot) && (primary || ['PENDING', 'CONFIRMED'].includes(b.status)) && (
        <a className="chip" href={whatsappTo(b.patientPhoneSnapshot, reminder(b))} target="_blank" rel="noopener noreferrer" data-wa-remind>
          تذكير
        </a>
      )}
      {canConfirm && b.account?.exists && !b.account.verified && (
        <button
          type="button"
          disabled={busyId === b.id}
          onClick={() =>
            confirm({
              title: `تأكيد إن رقم ${b.patientNameSnapshot} بتاع حساب المريض ده؟`,
              description: 'المريض لازم يكون قدامك. التأكيد بيربط زياراته بملفه.',
              confirmLabel: 'أيوة، اتأكد',
              cancelLabel: 'سيبها',
              onConfirm: () => verifyAccount(b),
            })
          }
        >
          تأكيد حساب المريض
        </button>
      )}
      {followUpsOpen && b.status === 'COMPLETED' && (
        <button type="button" onClick={() => setFollowUpFor(followUpFor === b.id ? '' : b.id)}>
          {followUpFor === b.id ? 'إغلاق المتابعة' : 'متابعة'}
        </button>
      )}
      {attachmentsOpen && ['CONFIRMED', 'CHECKED_IN', 'COMPLETED'].includes(b.status) && (
        <button type="button" onClick={() => setAttachFor(attachFor === b.id ? '' : b.id)}>
          {attachFor === b.id ? 'إغلاق المرفقات' : 'المرفقات'}
        </button>
      )}
      {canConfirm && patientCodesOpen && (
        <button
          type="button"
          disabled={busyId === b.id}
          onClick={() =>
            confirm({
              title: `نطلع كود لـ ${b.patientNameSnapshot}؟`,
              description: 'المريض لازم يكون قدامك ومعه رقمه.',
              confirmLabel: 'أيوة، اطلع الكود',
              cancelLabel: 'سيبها',
              onConfirm: () => issuePatientCode(b),
            })
          }
        >
          كود للمريض
        </button>
      )}
      {b.account?.verified && <span className="chip">حساب موثّق</span>}
      {patientFacts(b)}
    </div>
  );

  return (
    <div className="today-screen">
      <div className="chips" role="group" aria-label="الأيام">
        {days.map((d) => (
          <button
            key={d.key}
            type="button"
            className={`chip${d.offset === offset ? ' on' : ''}`}
            aria-pressed={d.offset === offset}
            onClick={() => {
              setOffset(d.offset);
              setMsg('');
              setPicker(null);
            }}
          >
            {dayLabel(d.key, d.offset)}
          </button>
        ))}
      </div>
      {msg && (
        <p className="manage-message" role="status">
          {msg}
        </p>
      )}
      {awaitingCode.length > 0 && (
        <div className="manage-message today-codes" aria-label="أكواد التحقق">
          <strong>أكواد تحقق من المريض ({awaitingCode.length})</strong>
          <p>
            الكود هنا بيتأكد إن الرقم بتاع المريض صح، مش بيأكد الحجز نفسه. الحجز المؤكد مؤكد بالفعل من أول ما اتحجز، والطلب بيفضل طلب لحد ما
            تقبله. اكتب الكود اللي وصل، أو ارفض لو مفيش رسالة.
          </p>
          {awaitingCode.map((b) => (
            <div className="today-code-row" key={b.id} data-code-booking={b.id}>
              <span>
                {b.patientNameSnapshot} · {b.publicReference}
                {b.confirmedStartAt || b.preferredStartAt
                  ? ` · ${timeOnly.format(new Date((b.confirmedStartAt ?? b.preferredStartAt) as string))}`
                  : ''}
                {' · '}
                {b.status === 'CONFIRMED' ? 'الحجز مؤكد' : b.status === 'PENDING' ? 'طلب لسه بيتأكد' : 'المريض وصل'}
                {b.code?.status === 'EXPIRED' ? ' · الكود انتهى' : ''}
              </span>
              <input
                aria-label={`كود ${b.patientNameSnapshot}`}
                inputMode="numeric"
                dir="ltr"
                maxLength={6}
                placeholder="الكود"
                value={codeDigits[b.id] ?? ''}
                disabled={busyId === b.id}
                onChange={(e) => setCodeDigits((current) => ({ ...current, [b.id]: e.target.value }))}
              />
              <button type="button" disabled={busyId === b.id} onClick={() => void verifyCode(b)}>
                تأكيد
              </button>
              {canConfirm && (
                <button type="button" disabled={busyId === b.id} onClick={() => void rejectCode(b)}>
                  رفض
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      {patientCode && (
        <div className="manage-message today-picker" aria-label="كود المريض">
          <strong>كود ملف {patientCode.name}</strong>
          <p className="ltr-inline" dir="ltr" style={{ fontSize: 30, fontWeight: 700, letterSpacing: 6 }}>
            {patientCode.code}
          </p>
          {patientCode.qr && (
            // The QR carries the number and the code, nothing else; the patient scans it on «ملفك عند ميعاد».
            <p>
              <img src={patientCode.qr} alt="كود (QR) للمريض" width={220} height={220} />
            </p>
          )}
          <p>الكود صالح ١٥ دقيقة وبس، وبيتفتح بيه ملفه أول مرة. بعد كده بيدخل بجوجل أو بالإيميل أو من الأجهزة الموثوقة.</p>
          <button type="button" className="field-inline" onClick={() => setPatientCode(null)}>
            تمام، قفله
          </button>
        </div>
      )}
      {picker && (
        <div className="manage-message today-picker">
          <strong>اختار ميعاد لـ {picker.booking.patientNameSnapshot}</strong>
          <DateField ariaLabel="اليوم" value={picker.date} onChange={(v) => void openPicker(picker.booking, v)} />
          {picker.loading ? (
            <p>جاري تحميل المواعيد...</p>
          ) : picker.slots.length ? (
            <div className="chips today-picker-slots">
              {picker.slots.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="chip"
                  disabled={busyId === picker.booking.id}
                  onClick={() => void confirmBooking(picker.booking, s.id)}
                >
                  {timeOnly.format(new Date(s.startsAt))}
                  {s.holdBookingId === picker.booking.id ? ' · محجوز مؤقتًا' : ''}
                </button>
              ))}
            </div>
          ) : (
            <p>مفيش مواعيد فاضية في اليوم ده.</p>
          )}
          <button type="button" className="field-inline" onClick={() => setPicker(null)}>
            إغلاق
          </button>
        </div>
      )}
      {loading ? (
        <p className="manage-message">جاري تحميل حجوزات اليوم...</p>
      ) : (
        <>
          <p className="today-totals" role="status">
            {(report?.totals?.activeBookings ?? 0) === 0
              ? 'مفيش حجوزات النهارده'
              : `${report?.totals?.activeBookings ?? 0} حجز في اليوم ده`}
            {byStatus.CHECKED_IN ? ` · وصل ${byStatus.CHECKED_IN}` : ''}
            {byStatus.PENDING ? ` · مستني تأكيد ${byStatus.PENDING}` : ''}
            {byStatus.COMPLETED ? ` · خلصوا ${byStatus.COMPLETED}` : ''}
            {byStatus.NO_SHOW ? ` · ماجوش ${byStatus.NO_SHOW}` : ''}
          </p>
          {next && (
            <article className="result-card result-card-focus" data-booking={next.id}>
              <div className="today-head">
                <h2>الجاي: {next.patientNameSnapshot}</h2>
                {next.confirmedStartAt && <span className="result-type">{timeOnly.format(new Date(next.confirmedStartAt))}</span>}
              </div>
              <p>
                {next.service}
                {next.doctor ? ` · د. ${doctorName(next.doctor)}` : ''}
              </p>
              <p className="ltr-inline" dir="ltr">
                {next.patientPhoneSnapshot} · {next.publicReference}
              </p>
              {actions(next, true)}
            </article>
          )}
          {rows.length ? (
            <div className="results-list">
              {rows.map((b) => {
                const start = b.confirmedStartAt ?? b.preferredStartAt;
                return (
                  <article className="result-card" key={b.id} data-booking={b.id}>
                    <div className="today-head">
                      <h2>{b.patientNameSnapshot}</h2>
                      <span className="result-type">{BOOKING_STATUS_AR[b.status] ?? 'حالة غير معروفة'}</span>
                    </div>
                    <p>
                      {start ? `${timeOnly.format(new Date(start))}${b.confirmedStartAt ? '' : ' (مقترح)'}` : 'من غير وقت'} · {b.service}
                      {b.doctor ? ` · د. ${doctorName(b.doctor)}` : ''}
                    </p>
                    <p className="ltr-inline" dir="ltr">
                      {b.patientPhoneSnapshot} · {b.publicReference}
                    </p>
                    {actions(b, false)}
                    {followUpFor === b.id ? (
                      <VisitFollowUpControl
                        call={call}
                        base={`/organizations/${organizationId}/branches/${branchId}/bookings/${b.id}/follow-up`}
                        defaultDays={14}
                        onClose={() => setFollowUpFor('')}
                      />
                    ) : null}
                    {attachFor === b.id ? (
                      <VisitAttachmentsPanel
                        call={call}
                        base={`/organizations/${organizationId}/branches/${branchId}/bookings/${b.id}/attachments`}
                        onClose={() => setAttachFor('')}
                      />
                    ) : null}
                  </article>
                );
              })}
            </div>
          ) : null}
          {/* The empty state belongs to the whole day, not to the list under the next patient: with one confirmed booking
          on the day, the list is empty and the day is not, and saying otherwise told the desk it had nothing. */}
          {day.length === 0 && (
            <div className="empty-state">
              <h2>مفيش حجوزات في اليوم ده</h2>
              <p>الحجوزات الجديدة بتظهر هنا أول ما المريض يحجز، ومعاها إشعار في الجرس. تقدر كمان تسجل حجز تليفون من «حجز تليفون».</p>
            </div>
          )}
        </>
      )}
      {dialog}
    </div>
  );
}
