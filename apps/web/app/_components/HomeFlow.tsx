'use client';

import { useMemo, useState } from 'react';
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

/** The ten specialities that fill most of the day here, so the picker stays one glance instead of a menu. */
const QUICK = ['أسنان', 'أطفال', 'باطنة', 'نساء وتوليد', 'عيون', 'عظام', 'جلدية', 'أنف وأذن', 'تحاليل', 'أشعة'];

/**
 * The home page is one path, not a brochure: what do you need, which clinic has a time, then the booking form that
 * already exists. Nothing here changes the booking: the last step hands the patient to /book with the same service
 * id the search results use.
 *
 * The first screen offers one way in: a single field that takes a doctor's name, a speciality, or the complaint in
 * the patient's own words, with the speciality picker as quick picks on the same block. There used to be a second
 * input for the complaint and a third form for search; both were the same question asked three times.
 */
export type TodaySlot = { slotId: string; serviceId: string; serviceName: string; startsAt: string };
const todayTime = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: 'numeric', minute: '2-digit' });

export default function HomeFlow({
  services,
  totalServices,
  todaySlots = [],
}: {
  services: FlowService[];
  totalServices: number;
  todaySlots?: TodaySlot[];
}) {
  const [step, setStep] = useState<1 | 2>(1);
  const [specialty, setSpecialty] = useState('');
  const [query, setQuery] = useState('');

  const bookable = useMemo(() => services.filter((s) => s.state === 'BOOKABLE' || s.state === 'REQUEST'), [services]);
  const shown = useMemo(() => {
    if (!specialty) return bookable;
    const needle = normalise(specialty);
    return bookable.filter((s) => normalise(`${s.name} ${s.org}`).includes(needle));
  }, [bookable, specialty]);
  const fallback = specialty && shown.length === 0;
  // A name is a search, not a complaint: "د حسن" must not be read as a toothache because of the letters in it.
  const namesADoctor = /^\s*(د\.?|دكتور|دكتورة)\s/.test(query);
  const guess = useMemo(() => (!namesADoctor && query.trim().length >= 2 ? suggestSpecialty(query) : null), [query, namesADoctor]);

  function pick(label: string) {
    setSpecialty(label);
    setStep(2);
  }

  /**
   * One submit, two honest outcomes: a complaint or speciality we recognise goes straight to the clinics that have a
   * time, and anything else is a normal search. The field keeps its GET action, so a name still lands on /search.
   */
  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (guess) {
      event.preventDefault();
      pick(guess.label);
    }
  }

  return (
    <section className="flow" aria-labelledby="flow-title">
      <div className="flow-head">
        <h2 id="flow-title">{step === 1 ? 'نساعدك إزاي؟' : specialty ? `مواعيد ${specialty}` : 'أقرب المواعيد المتاحة'}</h2>
        <p className="flow-sub">
          {step === 1 ? 'اختار تخصص، أو اكتب اسم الدكتور أو اللي حاسس بيه.' : 'دي العيادات اللي عندها ميعاد فاضي النهاردة أو بكرة.'}
        </p>
      </div>

      {step === 1 && (
        <>
          {/* Real availability, not a promise: these times come from the clinics' own schedules and disappear as they fill. */}
          {todaySlots.length > 0 && (
            <section className="today-strip" aria-labelledby="today-title">
              <h2 id="today-title">متاح النهاردة</h2>
              <div className="today-chips">
                {todaySlots.map((s) => (
                  <a className="today-chip" key={s.slotId} href={`/book?service=${s.serviceId}&mode=DIRECT`}>
                    <span>{s.serviceName}</span>
                    <b>{todayTime.format(new Date(s.startsAt))}</b>
                  </a>
                ))}
              </div>
              <p className="today-note">
                مواعيد حقيقية من جدول المكان. لو الميعاد اتاخد قبل ما تدوس، صفحة الحجز هتوريك أقرب مواعيد المكان.
              </p>
            </section>
          )}
          <form className="flow-entry" action="/search" role="search" onSubmit={onSubmit}>
            <label className="sr-only" htmlFor="flow-q">
              اسم الدكتور أو التخصص أو اللي حاسس بيه
            </label>
            <div className="flow-entry-row">
              <input
                id="flow-q"
                name="q"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="اسم الدكتور، التخصص، أو اللي حاسس بيه"
                autoComplete="off"
                enterKeyHint="search"
                aria-describedby="flow-line"
              />
              <button type="submit" className="btn btn-accent">
                ابحث
              </button>
            </div>
          </form>
          <p className="flow-line" id="flow-line">
            مش عارف تختار؟ اكتب اللي حاسس بيه في نفس الخانة، وهنقترح عليك التخصص.
          </p>
          {guess && (
            <p className="flow-hint" role="status">
              قصدك <strong>{guess.label}</strong>؟ دوس «ابحث» وهنوريك المواعيد.
            </p>
          )}
          <div className="flow-specialties" role="group" aria-label="تخصصات">
            {SPECIALTIES.filter((s) => QUICK.includes(s.label)).map((s) => (
              <button key={s.label} type="button" className="flow-specialty" onClick={() => pick(s.label)}>
                {s.label}
              </button>
            ))}
          </div>
        </>
      )}

      {step === 2 && (
        <>
          <div className="flow-bar">
            {/* One way back, not two: the same destination with two labels made the patient choose for no reason. */}
            <button
              type="button"
              className="flow-change"
              onClick={() => {
                setStep(1);
                setSpecialty('');
              }}
            >
              {specialty ? 'تغيير التخصص' : 'رجوع'}
            </button>
          </div>
          {fallback && (
            <p className="flow-hint" role="status">
              مفيش {specialty} متاح للحجز دلوقتي. دي أقرب العيادات المتاحة:
            </p>
          )}
          {shown.length === 0 && !fallback && (
            <div className="empty-state">
              <h2>مفيش مواعيد متاحة للحجز دلوقتي</h2>
              <p>الأماكن اللي عندنا تقدر تتصل بيها على طول، والمواعيد بتظهر أول ما العيادة تفتحها.</p>
              <a className="btn btn-accent" href="/directory">
                ميعادك
              </a>
            </div>
          )}
          <ul className="flow-list">
            {(fallback ? bookable : shown).map((s) => (
              <li key={s.id} className="flow-clinic">
                <div className="flow-clinic-main">
                  <strong>{s.org}</strong>
                  <span>
                    {s.name} · {s.village}
                  </span>
                  {s.nextSlotAt && <em>أقرب ميعاد {whenLabel(s.nextSlotAt)}</em>}
                </div>
                <a
                  className="btn btn-accent"
                  href={`/book?service=${encodeURIComponent(s.id)}${s.state === 'REQUEST' ? '&mode=REQUEST' : ''}`}
                >
                  {s.state === 'REQUEST' ? 'اطلب حجز' : 'اختار الميعاد'}
                </a>
              </li>
            ))}
          </ul>
          <p className="flow-more">
            <a href={`/search${specialty ? `?q=${encodeURIComponent(specialty)}` : ''}`}>شوف كل النتايج في البحث</a>
            {totalServices > shown.length && <span> · {totalServices} خدمة متاحة</span>}
          </p>
        </>
      )}
    </section>
  );
}
