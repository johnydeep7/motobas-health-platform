'use client';

import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { apiBase } from '../_lib/api-base';
import { CONTACT_TOPICS, PARTNER_TYPES, PHONE_PATTERN, cleanPhone } from '../_lib/inbound';
import type { ContactTopic, PartnerType } from '../_lib/inbound';

type Kind = 'contact' | 'partner';

type Props = {
  kind: Kind;
  /** The submit button's words, so the page can say what happens rather than a generic "send". */
  submitLabel: string;
  /** What the person is told once it lands. Written per form because the promise is different. */
  successTitle: string;
  successLines: string[];
  /** A starting choice, when the page was reached from a link that already says what the person needs. */
  defaultTopic?: ContactTopic;
  defaultPartnerType?: PartnerType;
};

/**
 * One form for both public forms. The fields are the same for a patient with a booking problem and a pharmacy that
 * wants to join: a name, a phone to answer on, one choice that tells him what this is about, and the words.
 *
 * Three things are sent that a person never fills in: `honeypot`, an empty hidden field a bot completes, and
 * `elapsedMs`, how long the form was on screen before it was sent. Together with the per-address rate limit on the
 * API they are the whole spam defence: nothing to solve, nothing to buy, nothing that slows a real visitor down.
 */
export default function InboundForm({ kind, submitLabel, successTitle, successLines, defaultTopic, defaultPartnerType }: Props) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [choice, setChoice] = useState<string>(kind === 'contact' ? defaultTopic ?? 'BOOKING' : defaultPartnerType ?? 'CLINIC');
  const [city, setCity] = useState('');
  const [message, setMessage] = useState('');
  const [consent, setConsent] = useState(false);
  const [honeypot, setHoneypot] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ reference: string } | null>(null);
  // Set once when the form first renders: the API uses it to tell a person typing from a script posting.
  const shownAt = useRef(Date.now());

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (name.trim().length < 2) { setError('اكتب اسمك.'); return; }
    if (!PHONE_PATTERN.test(cleanPhone(phone))) { setError('اكتب رقم موبايل صحيح، مثل 01012345678.'); return; }
    if (kind === 'partner' && city.trim().length < 2) { setError('اكتب المدينة أو القرية.'); return; }
    if (message.trim().length < 4) { setError('اكتب رسالتك في الخانة (4 حروف على الأقل).'); return; }
    if (!consent) { setError('لازم توافق إننا نحفظ رسالتك ونرد عليك.'); return; }
    setBusy(true);
    try {
      const body: Record<string, unknown> = {
        name: name.trim(),
        phone: cleanPhone(phone),
        message: message.trim(),
        consent: true,
        honeypot,
        elapsedMs: Date.now() - shownAt.current,
      };
      if (kind === 'contact') body.topic = choice;
      else { body.partnerType = choice; body.city = city.trim(); }
      const res = await fetch(`${apiBase}/public/${kind}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { reference?: string };
      if (res.ok && data.reference) { setDone({ reference: data.reference }); return; }
      setError(res.status === 429
        ? 'وصلتنا رسائل كتير من نفس الجهاز في وقت قصير. جرّب تاني بعد ساعة، أو ابعت على الإيميل اللي تحت.'
        : 'الرسالة ما وصلتش. راجع البيانات وجرّب تاني، أو ابعت على الإيميل اللي تحت.');
    } catch {
      setError('في مشكلة في الاتصال. جرّب تاني، أو ابعت على الإيميل اللي تحت.');
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return <div className="manage-panel" role="status" aria-live="polite">
      <p className="eyebrow">تم الإرسال</p>
      <h2>{successTitle}</h2>
      <p>رقم المتابعة: <strong dir="ltr">{done.reference}</strong></p>
      <p>خليه معاك، لو احتجت تسأل عن الرسالة.</p>
      <ul>{successLines.map((line) => <li key={line}>{line}</li>)}</ul>
      <p><a href="/">الرجوع للصفحة الرئيسية</a></p>
    </div>;
  }

  return <form className="manage-form manage-panel" onSubmit={submit} noValidate>
    <h2>{kind === 'contact' ? 'ابعت رسالتك' : 'قدّم طلب الشراكة'}</h2>

    <label htmlFor={`${kind}-name`}>الاسم</label>
    <input id={`${kind}-name`} name="name" autoComplete="name" required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />

    <label htmlFor={`${kind}-phone`}>رقم الموبايل (اللي هنرد عليه)</label>
    <input id={`${kind}-phone`} name="phone" dir="ltr" inputMode="tel" autoComplete="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="01xxxxxxxxx" />

    <label htmlFor={`${kind}-choice`}>{kind === 'contact' ? 'نوع المشكلة' : 'نوع الشريك'}</label>
    <select id={`${kind}-choice`} name={kind === 'contact' ? 'topic' : 'partnerType'} value={choice} onChange={(e) => setChoice(e.target.value)}>
      {(kind === 'contact' ? CONTACT_TOPICS : PARTNER_TYPES).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>

    {kind === 'partner' && <>
      <label htmlFor="partner-city">المدينة أو القرية</label>
      <input id="partner-city" name="city" required minLength={2} maxLength={80} value={city} onChange={(e) => setCity(e.target.value)} placeholder="مطوبس، السعادة، ..." />
    </>}

    <label htmlFor={`${kind}-message`}>{kind === 'contact' ? 'رسالتك' : 'ملاحظات عن المكان أو الشراكة'}</label>
    <textarea id={`${kind}-message`} name="message" required minLength={4} maxLength={2000} rows={5} value={message} onChange={(e) => setMessage(e.target.value)}
      placeholder={kind === 'contact' ? 'اكتب المشكلة بالتفصيل، ولو فيها رقم حجز اكتبه.' : 'اسم المكان، التخصص أو الخدمات، ومواعيد العمل لو تحب.'} />

    {/* The honeypot: off-screen, hidden from assistive tech, and never announced as a field. */}
    <div aria-hidden="true" style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, overflow: 'hidden' }}>
      <label htmlFor={`${kind}-website`}>الموقع</label>
      <input id={`${kind}-website`} name="website" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
    </div>

    <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontWeight: 400 }}>
      <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} style={{ minHeight: 0, width: 22, height: 22, marginTop: 4 }} />
      <span>أوافق إنكم تحفظوا الاسم والرقم والرسالة عشان تردوا عليّ. البيانات بتتشال لو طلبت.</span>
    </label>

    <button type="submit" disabled={busy}>{busy ? 'جاري الإرسال...' : submitLabel}</button>
    {error && <p className="manage-message" role="alert">{error}</p>}
  </form>;
}
