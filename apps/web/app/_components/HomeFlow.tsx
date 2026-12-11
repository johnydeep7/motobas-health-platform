'use client';

import { useMemo, useRef, useState } from 'react';
import { SPECIALTIES, normalise, suggestSpecialty } from '../_lib/specialty-hint';

export type FlowService = {
  id: string;
  name: string;
  org: string;
  branch: string;
  village: string;
  nextSlotAt: string | null;
  state: 'BOOKABLE' | 'REQUEST' | 'NO_SLOTS' | 'CALL';
  phone: string | null;
};

const timeFmt = new Intl.DateTimeFormat('ar-EG', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' });
const whenLabel = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const day = d.toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const tomorrow = new Date(Date.now() + 86400000).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const word = day === today ? 'النهاردة' : day === tomorrow ? 'بكرة' : timeFmt.format(d).split('،')[0];
  return `${word} ${d.toLocaleTimeString('ar-EG', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit' })}`;
};

/**
 * The home page is one path, not a brochure: what do you need, which clinic has a time, then the booking form that
 * already exists. Nothing here changes the booking: the last step hands the patient to /book with the same service
 * id the search results use.
 */
export default function HomeFlow({ services, totalServices }: { services: FlowService[]; totalServices: number }) {
  const [step, setStep] = useState<1 | 2>(1);
  const [specialty, setSpecialty] = useState('');
  const [complaint, setComplaint] = useState('');
  const [suggestion, setSuggestion] = useState<{ label: string; matched: string } | null>(null);
  const [asked, setAsked] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const bookable = useMemo(() => services.filter((s) => s.state === 'BOOKABLE' || s.state === 'REQUEST'), [services]);
  const shown = useMemo(() => {
    if (!specialty) return bookable;
    const needle = normalise(specialty);
    const hits = bookable.filter((s) => normalise(`${s.name} ${s.org}`).includes(needle));
    return hits;
  }, [bookable, specialty]);
  const fallback = specialty && shown.length === 0;

  function pick(label: string) { setSpecialty(label); setSuggestion(null); setStep(2); }
  function ask() {
    const guess = suggestSpecialty(complaint);
    setSuggestion(guess); setAsked(true);
    if (guess) pick(guess.label);
  }

  return <section className="flow" aria-labelledby="flow-title">
    <div className="flow-head">
      <p className="flow-step">الخطوة {step === 1 ? '١' : '٢'} من ٣</p>
      <h1 id="flow-title">{step === 1 ? 'محتاج إيه النهاردة؟' : specialty ? `مواعيد ${specialty}` : 'أقرب المواعيد المتاحة'}</h1>
      <p className="flow-sub">{step === 1
        ? 'اختار التخصص، أو اكتب اللي حاسس بيه وهنساعدك تختار.'
        : 'دي العيادات اللي عندها ميعاد فاضي النهاردة أو بكرة.'}</p>
    </div>

    {step === 1 && <>
      <div className="flow-specialties" role="list">
        {SPECIALTIES.filter((s) => ['أسنان', 'أطفال', 'باطنة', 'نساء وتوليد', 'عيون', 'عظام', 'جلدية', 'أنف وأذن', 'تحاليل', 'أشعة'].includes(s.label)).map((s) =>
          <button key={s.label} type="button" className="flow-specialty" onClick={() => pick(s.label)}>{s.label}</button>)}
      </div>
      <div className="flow-ask">
        <label htmlFor="complaint">مش عارف تختار؟ اكتب شكوتك بكلامك</label>
        <div className="flow-ask-row">
          <input id="complaint" ref={inputRef} value={complaint} onChange={(e) => { setComplaint(e.target.value); setAsked(false); }}
            placeholder="مثال: سناني بتوجعني" autoComplete="off" enterKeyHint="search"
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); ask(); } }} />
          <button type="button" className="btn btn-accent" onClick={ask} disabled={complaint.trim().length < 2}>اقترح لي</button>
        </div>
        {asked && !suggestion && <p className="flow-hint" role="status">مقدرتش أحدد التخصص من الكلام ده. اختار من اللي فوق، أو اكتب اسم التخصص.</p>}
        {suggestion && <p className="flow-hint" role="status">
          قصدك <strong>{suggestion.label}</strong>؟ لو مش هو، اختار تخصص تاني من فوق.
        </p>}
      </div>
      {/* Search did not disappear, it moved down: a patient who knows the name goes straight there. */}
      <form className="flow-search" action="/search" role="search">
        <label className="sr-only" htmlFor="flow-q">اسم الطبيب أو التخصص أو الخدمة</label>
        <input id="flow-q" name="q" type="search" placeholder="أو ابحث باسم الطبيب أو المكان" aria-label="اسم الطبيب أو التخصص أو الخدمة" />
        <button type="submit" className="btn btn-ghost">ابحث</button>
      </form>
    </>}

    {step === 2 && <>
      <div className="flow-bar">
        {/* One way back, not two: the same destination with two labels made the patient choose for no reason. */}
        <button type="button" className="flow-change" onClick={() => { setStep(1); setSpecialty(''); }}>{specialty ? 'تغيير التخصص' : 'رجوع'}</button>
      </div>
      {fallback && <p className="flow-hint" role="status">مفيش {specialty} متاح للحجز دلوقتي. دي أقرب العيادات المتاحة:</p>}
      {shown.length === 0 && !fallback && <div className="empty-state">
        <h2>مفيش مواعيد متاحة للحجز دلوقتي</h2>
        <p>الأماكن اللي في الدليل تقدر تتصل بيها على طول، والمواعيد بتظهر أول ما العيادة تفتحها.</p>
        <a className="btn btn-accent" href="/directory">شوف دليل الأماكن</a>
      </div>}
      <ul className="flow-list">
        {(fallback ? bookable : shown).map((s) => <li key={s.id} className="flow-clinic">
          <div className="flow-clinic-main">
            <strong>{s.org}</strong>
            <span>{s.name} · {s.village}</span>
            {s.nextSlotAt && <em>أقرب ميعاد {whenLabel(s.nextSlotAt)}</em>}
          </div>
          <a className="btn btn-accent" href={`/book?service=${encodeURIComponent(s.id)}${s.state === 'REQUEST' ? '&mode=REQUEST' : ''}`}>
            {s.state === 'REQUEST' ? 'اطلب حجز' : 'اختار الموعد'}
          </a>
        </li>)}
      </ul>
      <p className="flow-more">
        <a href={`/search${specialty ? `?q=${encodeURIComponent(specialty)}` : ''}`}>شوف كل النتايج في البحث</a>
        {totalServices > shown.length && <span> · {totalServices} خدمة في الدليل</span>}
      </p>
    </>}
  </section>;
}
